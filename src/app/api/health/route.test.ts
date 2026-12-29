import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/client", () => ({
  checkDbConnection: vi.fn(),
}));

vi.mock("@/lib/env", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/env")>()),
  requireDatabaseUrl: vi.fn(() => "postgresql://fake"),
}));

import { checkDbConnection } from "@/lib/db/client";
import { requireDatabaseUrl } from "@/lib/env";
import { GET } from "./route";
import { resetHealthCache } from "@/lib/db/health-cache";
import { logger } from "@/lib/logger";

describe("GET /api/health", () => {
  beforeEach(() => {
    resetHealthCache();
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    vi.spyOn(logger, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("returns 200 and status ok when the database is reachable", async () => {
    vi.mocked(checkDbConnection).mockResolvedValueOnce({
      ok: true,
      data: { latencyMs: 5 },
    });

    const response = await GET();

    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(typeof body.timestamp).toBe("string");
  });

  it("returns 503 and status degraded when the database is unreachable", async () => {
    vi.mocked(checkDbConnection).mockResolvedValueOnce({
      ok: false,
      error: "connection refused",
    });

    const response = await GET();

    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("error");

    // The response body must never leak the underlying error text — this is
    // a public, unauthenticated endpoint.
    expect(JSON.stringify(body)).not.toContain("connection refused");
  });

  it("returns 503 when the DATABASE_URL environment variable is missing, without calling checkDbConnection", async () => {
    vi.mocked(requireDatabaseUrl).mockImplementationOnce(() => {
      throw new Error("DATABASE_URL tidak ditemukan.");
    });

    const response = await GET();

    expect(response.status).toBe(503);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body.status).toBe("degraded");
    expect(body.database).toBe("error");
    expect(checkDbConnection).not.toHaveBeenCalled();
  });

  describe("the database check is cached for 10 seconds (it is public and unauthenticated)", () => {
    const reachable = { ok: true as const, data: { latencyMs: 5 } };

    it("asks the database once for many requests inside the window, and keeps a fresh timestamp", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-28T10:00:00.000Z"));
      vi.mocked(checkDbConnection).mockResolvedValue(reachable);
      const first = (await (await GET()).json()) as { timestamp: string };
      vi.setSystemTime(new Date("2026-11-28T10:00:05.000Z"));
      const second = (await (await GET()).json()) as { timestamp: string };
      await GET();
      expect(checkDbConnection).toHaveBeenCalledTimes(1);
      expect(first.timestamp).toBe("2026-11-28T10:00:00.000Z");
      expect(second.timestamp).toBe("2026-11-28T10:00:05.000Z");
    });

    it("asks again once the window has passed", async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-11-28T10:00:00.000Z"));
      vi.mocked(checkDbConnection).mockResolvedValue(reachable);
      await GET();
      vi.setSystemTime(new Date("2026-11-28T10:00:10.001Z"));
      await GET();
      expect(checkDbConnection).toHaveBeenCalledTimes(2);
    });

    it("shares one check between requests that arrive at the same moment", async () => {
      vi.mocked(checkDbConnection).mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(() => {
              resolve(reachable);
            }, 20),
          ),
      );
      const responses = await Promise.all([GET(), GET(), GET()]);
      expect(responses.map((r) => r.status)).toEqual([200, 200, 200]);
      expect(checkDbConnection).toHaveBeenCalledTimes(1);
    });

    it("caches a failed check too, so a down database is not hammered, and answers 503", async () => {
      vi.mocked(checkDbConnection).mockResolvedValue({ ok: false, error: "down" });
      expect((await GET()).status).toBe(503);
      expect((await GET()).status).toBe(503);
      expect(checkDbConnection).toHaveBeenCalledTimes(1);
    });
  });
});
