import { and, asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeProvider, createGateway, defaultRouting } from "@/lib/ai";
import {
  aiCalls,
  appErrors,
  cpElements,
  curriculumVersions,
  generationRequests,
  generationRuns,
  jobs,
  learningObjectives,
  questions,
  usageEvents,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { createJobQueue } from "@/lib/jobs/queue";
import { createRegistry } from "@/lib/jobs/registry";
import { runJobs } from "@/lib/jobs/runner";
import { createGenerateBatchHandler } from "./generate-batch";
import {
  batchJson,
  buildContext,
  seedCurriculum,
  seedGenerationRequest,
} from "./test-support";

// Every call of the fake provider sees the real prompt; a test can read what a batch was asked.
let database: TestDatabase;
let nowMs = Date.parse("2026-10-11T10:00:00.000Z");
const clock = () => new Date(nowMs);

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  nowMs = Date.parse("2026-10-11T10:00:00.000Z");
  const d = database.db;
  await d.delete(verificationRuns);
  await d.delete(questions);
  await d.delete(generationRuns);
  await d.delete(aiCalls);
  await d.delete(usageEvents);
  await d.delete(appErrors);
  await d.delete(generationRequests);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
});

const primaryOnly = {
  ...defaultRouting,
  generate_questions: [defaultRouting.generate_questions[0]],
};

function setup(responses: (string | Error)[]) {
  const provider = createFakeProvider("groq", responses);
  const handler = createGenerateBatchHandler({
    db: database.db,
    createGateway: (budget) =>
      createGateway({ routing: primaryOnly, providers: { groq: provider }, budget }),
    now: clock,
    verify: false,
  });
  return { provider, handler };
}

const paramsFor = (
  c: { topicId: string; versionId: string },
  quantity: number,
  levels = { lots: 20, mots: 40, hots: 40 },
) => ({
  version: 2,
  grade: 8,
  topicId: c.topicId,
  topicStableKey: "spldv",
  topicTitle: "SPLDV",
  curriculumVersionId: c.versionId,
  difficulty: "sedang",
  style: "kontekstual",
  figures: "off",
  levels,
  composition: [{ type: "multiple_choice", count: quantity }],
  quantity,
});

const draftRows = (requestId: string) =>
  database.db
    .select({
      batchNo: questions.batchNo,
      level: questions.cognitiveLevel,
      id: questions.id,
    })
    .from(questions)
    .where(eq(questions.generationRequestId, requestId))
    .orderBy(asc(questions.batchNo), asc(questions.createdAt), asc(questions.id));

const statusOf = async (requestId: string) =>
  (
    await database.db
      .select({ status: generationRequests.status })
      .from(generationRequests)
      .where(eq(generationRequests.id, requestId))
  )[0]?.status;

describe("generate_batch in batches", () => {
  it("writes 20 questions as 4 batches of 5, one batch per step", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 20,
      ...c,
      params: paramsFor(c, 20),
    });
    const { handler, provider } = setup([
      batchJson(5),
      batchJson(5),
      batchJson(5),
      batchJson(5),
    ]);

    const results = [];
    for (let step = 0; step < 4; step += 1) {
      results.push(
        await handler(await buildContext(database.db, jobId, { now: clock() })),
      );
      expect(await draftRows(requestId)).toHaveLength(5 * (step + 1));
    }

    expect(results.slice(0, 3).map((r) => r.kind)).toEqual(["defer", "defer", "defer"]);
    // Between batches the job is due again at once and the request keeps running.
    for (const result of results.slice(0, 3)) {
      // A saved batch also starts the retry count of the next one again.
      expect(result).toMatchObject({
        kind: "defer",
        runAfter: clock(),
        resetAttempts: true,
      });
    }
    expect(results[0]).toMatchObject({
      progress: { step: "batch_saved", done: 5, total: 20, batches: 4 },
    });
    expect(results[3]).toMatchObject({
      kind: "done",
      progress: { step: "saved", done: 20, total: 20 },
    });
    expect(provider.calls).toHaveLength(4);
    const rows = await draftRows(requestId);
    expect([...new Set(rows.map((row) => row.batchNo))]).toEqual([1, 2, 3, 4]);
    expect(await statusOf(requestId)).toBe("succeeded");
    // The status stayed "running" between batches, never "deferred".
    const events = await database.db.select().from(usageEvents);
    expect(events.filter((event) => event.event === "generation_completed")).toHaveLength(
      1,
    );
  });

  it("works the level mix out over the whole request, not per batch", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 20,
      ...c,
      params: paramsFor(c, 20, { lots: 10, mots: 30, hots: 60 }),
    });
    const { handler } = setup([batchJson(5), batchJson(5), batchJson(5), batchJson(5)]);
    for (let step = 0; step < 4; step += 1) {
      await handler(await buildContext(database.db, jobId, { now: clock() }));
    }
    const rows = await draftRows(requestId);
    const count = (level: string) => rows.filter((row) => row.level === level).length;
    // 10 / 30 / 60 of 20 is 2 / 6 / 12. Worked out per batch of 5 it would be 4 / 4 / 12.
    expect([count("lots"), count("mots"), count("hots")]).toEqual([2, 6, 12]);
  });

  it("resumes after batch 2 with the cursor at the first batch without drafts", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 20,
      ...c,
      params: paramsFor(c, 20),
    });
    const first = setup([batchJson(5), batchJson(5)]);
    await first.handler(await buildContext(database.db, jobId, { now: clock() }));
    await first.handler(await buildContext(database.db, jobId, { now: clock() }));
    expect(await draftRows(requestId)).toHaveLength(10);

    // A new handler instance (a new invocation) with the next two answers.
    const second = setup([batchJson(5), batchJson(5)]);
    const third = await second.handler(
      await buildContext(database.db, jobId, { now: clock() }),
    );
    expect(third.kind).toBe("defer");
    expect(second.provider.calls).toHaveLength(1);
    expect(await draftRows(requestId)).toHaveLength(15);
    const done = await second.handler(
      await buildContext(database.db, jobId, { now: clock() }),
    );
    expect(done.kind).toBe("done");
    const rows = await draftRows(requestId);
    expect(rows.filter((row) => row.batchNo === 3)).toHaveLength(5);
    expect(rows.filter((row) => row.batchNo === 4)).toHaveLength(5);
  });

  it("writes a batch only once when a step is repeated after a crash", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 10,
      ...c,
      params: paramsFor(c, 10),
    });
    const { handler, provider } = setup([batchJson(5), batchJson(5)]);
    // Batch 1 was saved, but the runner never recorded the step (it crashed): the same step again
    // must continue with batch 2, not write batch 1 twice.
    await handler(await buildContext(database.db, jobId, { now: clock() }));
    await handler(await buildContext(database.db, jobId, { now: clock() }));
    expect(provider.calls).toHaveLength(2);
    expect(await draftRows(requestId)).toHaveLength(10);
    // A third, stray repeat finds nothing left to write.
    const again = await handler(await buildContext(database.db, jobId, { now: clock() }));
    expect(again.kind).toBe("done");
    expect(provider.calls).toHaveLength(2);
    expect(await draftRows(requestId)).toHaveLength(10);
  });

  it("keeps the batches written when a later batch fails for good: the request is partial", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 10,
      ...c,
      params: paramsFor(c, 10),
    });
    // Batch 2 comes back with questions that all fail the structural check.
    const parsed = JSON.parse(batchJson(5)) as { questions: Record<string, unknown>[] };
    const broken = JSON.stringify({
      questions: parsed.questions.map((question) => ({ ...question, correctLabel: "A" })),
    });
    const { handler } = setup([batchJson(5), broken]);
    await handler(await buildContext(database.db, jobId, { now: clock() }));
    await expect(
      handler(await buildContext(database.db, jobId, { now: clock(), attempts: 2 })),
    ).rejects.toMatchObject({ code: "structural_failed" });
    expect(await draftRows(requestId)).toHaveLength(5);
    expect(await statusOf(requestId)).toBe("partial");
  });

  it("defers a batch the minute budget refuses, with no attempt used", async () => {
    const c = await seedCurriculum(database.db);
    const { jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 10,
      ...c,
      params: paramsFor(c, 10),
    });
    // The first call spent almost the whole minute.
    await database.db.insert(aiCalls).values({
      ownerId: USER_A,
      task: "generate_questions",
      provider: "groq",
      model: defaultRouting.generate_questions[0].model,
      promptVersion: "generate-mc.id@4",
      inputTokens: 7_900,
      outputTokens: 0,
      outcome: "ok",
      createdAt: new Date(clock().getTime() - 5_000),
    });
    const { handler, provider } = setup([batchJson(5)]);
    const result = await handler(
      await buildContext(database.db, jobId, { now: clock() }),
    );
    expect(result).toMatchObject({
      kind: "defer",
      progress: { messageKey: "quota_minute" },
    });
    expect(provider.calls).toHaveLength(0);
    const [job] = await database.db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job.attempts).toBe(0);
  });

  it("carries the hop count of the follow-up run from step to step", async () => {
    const c = await seedCurriculum(database.db);
    const { jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 10,
      ...c,
      params: paramsFor(c, 10),
    });
    const { handler } = setup([batchJson(5), batchJson(5)]);
    const context = await buildContext(database.db, jobId, { now: clock() });
    const first = await handler({
      ...context,
      progress: { step: "x", done: 0, total: 10, hops: 3 },
    });
    expect(first).toMatchObject({ kind: "defer", progress: { hops: 3 } });
  });

  it("runs all four batches through the real runner and queue, with attempts untouched", async () => {
    const c = await seedCurriculum(database.db);
    const { requestId, jobId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 20,
      ...c,
      params: paramsFor(c, 20),
    });
    await database.db
      .update(jobs)
      .set({ status: "queued", lockToken: null, lockedAt: null, runAfter: clock() })
      .where(eq(jobs.id, jobId));
    const { handler, provider } = setup([
      batchJson(5),
      batchJson(5),
      batchJson(5),
      batchJson(5),
    ]);
    const registry = createRegistry();
    registry.register("generate_batch", handler);
    const summary = await runJobs({
      queue: createJobQueue(database.db, clock),
      registry,
      now: clock,
      budgetMs: 240_000,
    });
    expect(provider.calls).toHaveLength(4);
    expect(summary).toMatchObject({ ran: 4, deferred: 3, succeeded: 1, failed: 0 });
    const [job] = await database.db.select().from(jobs).where(eq(jobs.id, jobId));
    expect(job).toMatchObject({ status: "succeeded", attempts: 0 });
    expect(await statusOf(requestId)).toBe("succeeded");
    expect(
      await database.db
        .select()
        .from(questions)
        .where(and(eq(questions.generationRequestId, requestId))),
    ).toHaveLength(20);
  });
});

vi.setConfig({ testTimeout: 60_000 });
