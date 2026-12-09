import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const RESULT = { steps: [], jobs: null, budgetMs: 200_000 };
const { afterMock, runTickMock, recordRunMock, leaseState, chainMock } = vi.hoisted(
  () => ({
    chainMock: vi.fn<(input: Record<string, unknown>) => Promise<unknown>>(() =>
      Promise.resolve({ kind: "none" }),
    ),
    // The lease and the slot are their own units (run-lease.test.ts, slot-claim.test.ts); here they
    // are switches: held or free.
    leaseState: { held: false, jobsOnlyHeld: false },
    afterMock: vi.fn<(task: () => Promise<void>) => void>(),
    runTickMock: vi.fn<(input: { housekeeping: { name: string }[] }) => Promise<unknown>>(
      () => Promise.resolve({ steps: [], jobs: null, budgetMs: 200_000 }),
    ),
    recordRunMock: vi.fn<
      (
        db: unknown,
        input: { at: Date; trigger: string; result: unknown },
      ) => Promise<void>
    >(() => Promise.resolve()),
  }),
);
vi.mock("next/server", () => ({
  after: (task: () => Promise<void>) => {
    afterMock(task);
  },
}));
vi.mock("@/lib/jobs/tick", () => ({ runTick: runTickMock }));
vi.mock("@/lib/jobs/chain", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/jobs/chain")>()),
  chainNextRun: chainMock,
}));
vi.mock("@/lib/jobs/run-record", () => ({ recordRun: recordRunMock }));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => "db" }));
vi.mock("@/lib/jobs/run-lease", () => ({
  withRunLease: async (_db: unknown, task: () => Promise<void>) => {
    if (leaseState.held) return { ran: false };
    await task();
    return { ran: true };
  },
  RUN_LEASE_SECONDS: 330,
}));
vi.mock("@/lib/db/slot-claim", () => ({
  claimSlot: () =>
    Promise.resolve({ won: !leaseState.jobsOnlyHeld, release: () => Promise.resolve() }),
}));

import { GET, HEAD, maxDuration, POST } from "./route";
import { logger } from "@/lib/logger";

const SECRET = "c".repeat(40);
const call = (method: "GET" | "POST", authorization?: string) =>
  new Request("http://localhost:3000/api/jobs/run", {
    method,
    headers: authorization ? { authorization } : {},
  });

beforeEach(() => {
  afterMock.mockReset();
  runTickMock.mockClear();
  recordRunMock.mockClear();
  chainMock.mockClear();
  leaseState.held = false;
  leaseState.jobsOnlyHeld = false;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("/api/jobs/run", () => {
  it("keeps Hobby's 300 s maximum", () => {
    expect(maxDuration).toBe(300);
  });

  it("GET with Bearer CRON_SECRET answers 202 and schedules one run with trigger cron", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const response = await GET(call("GET", `Bearer ${SECRET}`));
    expect(response.status).toBe(202);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(afterMock).toHaveBeenCalledTimes(1);
    expect(runTickMock).not.toHaveBeenCalled();
    await afterMock.mock.calls[0][0]();
    expect(runTickMock).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      { module: "jobs", trigger: "cron" },
      "jobs: run started",
    );
  });

  it("skips only the housekeeping when another run holds the lease: due jobs still run", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    leaseState.held = true;
    const response = await POST(call("POST", `Bearer ${SECRET}`));
    expect(response.status).toBe(202);
    await afterMock.mock.calls[0][0]();
    expect(runTickMock).toHaveBeenCalledTimes(1);
    expect(runTickMock.mock.calls[0][0].housekeeping).toEqual([]);
    expect(recordRunMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      { module: "jobs", trigger: "manual" },
      "jobs: housekeeping skipped, another run holds the lease; running due jobs only",
    );
  });

  it("starts no second jobs-only run while one is going", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    leaseState.held = true;
    leaseState.jobsOnlyHeld = true;
    const response = await POST(call("POST", `Bearer ${SECRET}`));
    expect(response.status).toBe(202);
    await afterMock.mock.calls[0][0]();
    expect(runTickMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith(
      { module: "jobs", trigger: "manual" },
      "jobs: run skipped, another run holds the lease and a jobs-only run is going",
    );
  });

  it("POST with the secret schedules trigger manual", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const info = vi.spyOn(logger, "info").mockImplementation(() => undefined);
    const response = await POST(call("POST", `Bearer ${SECRET}`));
    expect(response.status).toBe(202);
    await afterMock.mock.calls[0][0]();
    expect(info).toHaveBeenCalledWith(
      { module: "jobs", trigger: "manual" },
      "jobs: run started",
    );
  });

  it.each([
    ["without a header", "c".repeat(40), undefined],
    ["with a wrong secret", "c".repeat(40), `Bearer ${"d".repeat(40)}`],
    ["with CRON_SECRET unset", "", `Bearer `],
    ["with CRON_SECRET shorter than 32", "c".repeat(31), `Bearer ${"c".repeat(31)}`],
  ])("GET %s answers 401 and schedules nothing", async (_name, secret, header) => {
    vi.stubEnv("CRON_SECRET", secret);
    const response = await GET(call("GET", header));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(afterMock).not.toHaveBeenCalled();
    expect(runTickMock).not.toHaveBeenCalled();
  });

  it("HEAD answers 405 and never starts a run, even with the secret", () => {
    // Next derives HEAD from GET unless the route exports it; that would be a third, mislabelled
    // way to start the daily run.
    vi.stubEnv("CRON_SECRET", SECRET);
    const response = HEAD();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, POST");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(afterMock).not.toHaveBeenCalled();
    expect(runTickMock).not.toHaveBeenCalled();
  });

  it("runs the housekeeping in the binding order, then records the run with its trigger", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    vi.spyOn(logger, "info").mockImplementation(() => undefined);
    await GET(call("GET", `Bearer ${SECRET}`));
    await afterMock.mock.calls[0][0]();
    expect(runTickMock.mock.calls[0][0].housekeeping.map((step) => step.name)).toEqual([
      "settleRegenerations",
      "pruneAccounts",
      "sendAdminNotices",
      "backfillSearchText",
      "purgeTrash",
      "purgeExports",
      "sweepMaterials",
      "sweepSolver",
      "checkStorageAlerts",
    ]);
    expect(recordRunMock).toHaveBeenCalledTimes(1);
    const [db, input] = recordRunMock.mock.calls[0];
    expect(db).toBe("db");
    expect(input.at).toBeInstanceOf(Date);
    expect(input.trigger).toBe("cron");
    expect(input.result).toEqual(RESULT);
  });

  it("writes no record for a refused request", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    await POST(call("POST", `Bearer ${"x".repeat(40)}`));
    expect(afterMock).not.toHaveBeenCalled();
    expect(recordRunMock).not.toHaveBeenCalled();
  });

  describe("the follow-up run", () => {
    const ORIGIN = "https://mitra.example.test";

    it("asks for one more run after the work, with the host from the environment", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      vi.stubEnv("BETTER_AUTH_URL", `${ORIGIN}/ignored/path`);
      // A hostile Host header must change nothing.
      const request = new Request("http://evil.example.test/api/jobs/run", {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}`, host: "evil.example.test" },
      });
      await POST(request);
      await afterMock.mock.calls[0][0]();
      expect(chainMock).toHaveBeenCalledTimes(1);
      const input = chainMock.mock.calls[0][0];
      expect(input.origin).toBe(ORIGIN);
      expect(input.secret).toBe(SECRET);
      expect(runTickMock.mock.invocationCallOrder[0]).toBeLessThan(
        chainMock.mock.invocationCallOrder[0],
      );
    });

    it("runs no housekeeping for the app's own call (only=jobs) but still the jobs", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      const request = new Request("http://localhost:3000/api/jobs/run?only=jobs", {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}` },
      });
      await POST(request);
      await afterMock.mock.calls[0][0]();
      expect(runTickMock).toHaveBeenCalledTimes(1);
      expect(runTickMock.mock.calls[0][0].housekeeping).toEqual([]);
      expect(recordRunMock).not.toHaveBeenCalled();
      expect(chainMock).toHaveBeenCalledTimes(1);
    });

    it("gives no origin for an address that is not safe to call", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      vi.stubEnv("BETTER_AUTH_URL", "http://mitra.example.test");
      await POST(call("POST", `Bearer ${SECRET}`));
      await afterMock.mock.calls[0][0]();
      expect(chainMock.mock.calls[0][0].origin).toBeUndefined();
    });

    it("spends no follow-up when it lost the jobs-only slot and did no work", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      vi.spyOn(logger, "warn").mockImplementation(() => undefined);
      leaseState.held = true;
      leaseState.jobsOnlyHeld = true;
      await POST(call("POST", `Bearer ${SECRET}`));
      await afterMock.mock.calls[0][0]();
      expect(runTickMock).not.toHaveBeenCalled();
      expect(chainMock).not.toHaveBeenCalled();
    });

    it("does not ask for a follow-up when the request was refused", async () => {
      vi.stubEnv("CRON_SECRET", SECRET);
      await POST(call("POST", `Bearer ${"x".repeat(40)}`));
      expect(chainMock).not.toHaveBeenCalled();
    });
  });
});
