import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { jobs } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { logger } from "@/lib/logger";
import { chainNextRun, MAX_HOPS, resolveChainOrigin } from "./chain";
import { createJobQueue } from "./queue";

const T0 = Date.parse("2026-12-09T10:00:00.000Z");
const SECRET = "s".repeat(40);
const ORIGIN = "https://mitra.example.test";

let database: TestDatabase;
let nowMs = T0;
const clock = () => new Date(nowMs);

const enqueue = async (
  overrides: { progress?: Record<string, unknown> } & Record<string, unknown> = {},
) => {
  const { progress, ...rest } = overrides;
  const job = await createJobQueue(database.db, clock).enqueue({
    ownerId: USER_A,
    type: "generate_batch",
    status: "deferred",
    runAfter: new Date(T0 + 60_000),
    ...rest,
  });
  if (progress) {
    await database.db.update(jobs).set({ progress }).where(eq(jobs.id, job.id));
  }
  return job;
};
const rowOf = async (id: string) =>
  (await database.db.select().from(jobs).where(eq(jobs.id, id)))[0];

const okResponse = () => Promise.resolve(new Response(null, { status: 202 }));
const setup = (overrides: Partial<Parameters<typeof chainNextRun>[0]> = {}) => {
  const fetchFn = vi.fn<typeof fetch>(okResponse);
  const sleep = vi.fn<(ms: number) => Promise<void>>((ms) => {
    nowMs += ms;
    return Promise.resolve();
  });
  return {
    fetchFn,
    sleep,
    input: {
      db: database.db,
      now: clock,
      sleep,
      fetchFn,
      origin: ORIGIN,
      secret: SECRET,
      endsAt: T0 + 270_000,
      ...overrides,
    },
  };
};

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  nowMs = T0;
  await database.db.delete(jobs);
  vi.restoreAllMocks();
});

describe("chainNextRun", () => {
  it("waits until a deferred batch is due, then calls the run route once, signed", async () => {
    const job = await enqueue({ progress: { step: "deferred", done: 5, total: 20 } });
    const { input, fetchFn, sleep } = setup();
    const result = await chainNextRun(input);
    expect(result).toEqual({ kind: "called", hops: 1 });
    expect(sleep).toHaveBeenCalledWith(60_000);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe(`${ORIGIN}/api/jobs/run?only=jobs`);
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(new Headers(init?.headers).get("authorization")).toBe(`Bearer ${SECRET}`);
    expect((await rowOf(job.id)).progress).toMatchObject({ done: 5, total: 20, hops: 1 });
  });

  it("does not wait when the batch is already due", async () => {
    await enqueue({ status: "queued", runAfter: new Date(T0 - 1) });
    const { input, sleep, fetchFn } = setup();
    expect(await chainNextRun(input)).toEqual({ kind: "called", hops: 1 });
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("stops at the hop cap", async () => {
    await enqueue({ progress: { step: "deferred", done: 5, total: 20, hops: MAX_HOPS } });
    const { input, fetchFn } = setup();
    expect(await chainNextRun(input)).toEqual({ kind: "none" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("makes the last allowed hop and none after it", async () => {
    const job = await enqueue({
      progress: { step: "x", done: 0, total: 5, hops: MAX_HOPS - 1 },
    });
    const { input, fetchFn } = setup();
    expect(await chainNextRun(input)).toEqual({ kind: "called", hops: MAX_HOPS });
    expect((await rowOf(job.id)).progress).toMatchObject({ hops: MAX_HOPS });
    expect(await chainNextRun(setup().input)).toEqual({ kind: "none" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("starts over from progress that is not an object, and counts on from there", async () => {
    const job = await enqueue();
    await database.db
      .update(jobs)
      .set({ progress: [{ step: "x" }, '{"hops":1}'] as never })
      .where(eq(jobs.id, job.id));
    expect(await chainNextRun(setup().input)).toEqual({ kind: "called", hops: 1 });
    expect(await chainNextRun(setup().input)).toEqual({ kind: "called", hops: 2 });
    expect((await rowOf(job.id)).progress).toEqual({ hops: 2 });
  });

  // postgres.js JSON-encodes a string bound straight to jsonb, so the count could never be read
  // back. PGlite does not, so the binding itself is checked.
  it("binds the count as text before making it jsonb", async () => {
    await enqueue({ progress: { step: "deferred", done: 5, total: 20 } });
    const statements = vi.spyOn(database.client, "query");
    await chainNextRun(setup().input);
    const update = statements.mock.calls
      .map(([statement]) => statement)
      .find((statement) => statement.startsWith('update "jobs"'));
    expect(update).toMatch(/\|\| \$\d+::text::jsonb/);
  });

  it("ignores a batch due later than 90 s, other job types and finished jobs", async () => {
    await enqueue({ runAfter: new Date(T0 + 91_000) });
    await enqueue({ type: "export", runAfter: new Date(T0) });
    const finished = await enqueue({ status: "queued", runAfter: new Date(T0 - 5) });
    await database.db
      .update(jobs)
      .set({ status: "succeeded" })
      .where(eq(jobs.id, finished.id));
    const { input, fetchFn } = setup();
    expect(await chainNextRun(input)).toEqual({ kind: "none" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("does not wait past the function's time", async () => {
    await enqueue({ runAfter: new Date(T0 + 60_000) });
    const { input, fetchFn, sleep } = setup({ endsAt: T0 + 70_000 });
    expect(await chainNextRun(input)).toEqual({ kind: "none" });
    expect(sleep).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("does nothing without an origin or a long enough secret", async () => {
    await enqueue();
    for (const patch of [
      { origin: undefined },
      { secret: undefined },
      { secret: "short" },
    ]) {
      const { input, fetchFn } = setup(patch);
      expect(await chainNextRun(input)).toEqual({ kind: "none" });
      expect(fetchFn).not.toHaveBeenCalled();
    }
  });

  it("counts the hop even when the call fails, and never logs the secret", async () => {
    const job = await enqueue();
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { input } = setup({
      fetchFn: vi.fn<typeof fetch>(() =>
        Promise.reject(new Error(`boom Bearer ${SECRET}`)),
      ),
    });
    expect(await chainNextRun(input)).toEqual({ kind: "failed", hops: 1 });
    expect((await rowOf(job.id)).progress).toMatchObject({ hops: 1 });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(SECRET);
  });

  it("reports a protected deployment's answer by status only", async () => {
    await enqueue();
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    const { input } = setup({
      fetchFn: vi.fn<typeof fetch>(() =>
        Promise.resolve(new Response("<html>login</html>", { status: 401 })),
      ),
    });
    expect(await chainNextRun(input)).toEqual({ kind: "failed", hops: 1 });
    expect(warn).toHaveBeenCalledWith(
      { module: "jobs", status: 401 },
      "jobs: the follow-up run was refused",
    );
  });
});

describe("resolveChainOrigin", () => {
  it.each([
    ["https://mitra.example.test/some/path?x=1", "https://mitra.example.test"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["http://127.0.0.1:3000", "http://127.0.0.1:3000"],
  ])("accepts %s", (value, expected) => {
    expect(resolveChainOrigin(value)).toBe(expected);
  });

  it.each([
    undefined,
    "",
    "not a url",
    "http://mitra.example.test",
    "ftp://mitra.example.test",
    "https://user:pass@mitra.example.test",
  ])("refuses %s", (value) => {
    expect(resolveChainOrigin(value)).toBeUndefined();
  });
});
