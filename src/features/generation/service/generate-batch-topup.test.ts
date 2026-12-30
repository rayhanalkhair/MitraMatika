import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AiProviderError,
  createFakeProvider,
  createGateway,
  defaultRouting,
} from "@/lib/ai";
import type { FakeResponse } from "@/lib/ai/providers/fake";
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
  stimuli,
  topics,
  usageEvents,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { HandlerResult } from "@/lib/jobs/handler";
import type { Progress } from "@/lib/jobs/types";
import { createGenerateBatchHandler } from "./generate-batch";
import { estimateBatchTokens, GENERATE_QUOTA, SOLVE_QUOTA } from "./quota";
import {
  batchJson,
  buildContext,
  questionJson,
  seedCurriculum,
  seedGenerationRequest,
  solverPicking,
} from "./test-support";
import { shortBatchJson } from "./fixtures";

let database: TestDatabase;
const NOW = new Date("2026-10-11T10:00:00.000Z");

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  const d = database.db;
  await d.delete(verificationRuns);
  await d.delete(questions);
  await d.delete(stimuli);
  await d.delete(generationRuns);
  await d.delete(aiCalls);
  await d.delete(usageEvents);
  await d.delete(appErrors);
  await d.delete(generationRequests);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
});

const routing = {
  ...defaultRouting,
  generate_questions: [defaultRouting.generate_questions[0]],
};

function setup(responses: FakeResponse[], verify = false, now = () => NOW) {
  const provider = createFakeProvider("groq", responses);
  const handler = createGenerateBatchHandler({
    db: database.db,
    createGateway: (budget) =>
      createGateway({ routing, providers: { groq: provider }, budget }),
    now,
    verify,
  });
  return { provider, handler };
}

const batchOf = (...items: unknown[]) => JSON.stringify({ questions: items });
// The marked option is not the answer: refused by the structural checks.
const wrong = (n: number) => ({ ...questionJson(n), correctLabel: "A" });
const twoOfThree = batchOf(questionJson(1), questionJson(2), wrong(3));

async function seed(quantity: number, composition?: object[]) {
  const c = await seedCurriculum(database.db);
  return seedGenerationRequest(database.db, {
    ownerId: USER_A,
    ...c,
    params: {
      version: 2,
      grade: 8,
      topicId: c.topicId,
      topicStableKey: "spldv",
      topicTitle: "SPLDV",
      curriculumVersionId: c.versionId,
      difficulty: "sedang",
      style: "kontekstual",
      figures: "off",
      levels: { lots: 20, mots: 40, hots: 40 },
      composition: composition ?? [{ type: "multiple_choice", count: quantity }],
      quantity,
    },
  });
}

// Runs the job's steps as the runner would, each with the progress of the one before.
async function drive(
  handler: ReturnType<typeof setup>["handler"],
  jobId: string,
): Promise<HandlerResult[]> {
  const results: HandlerResult[] = [];
  let progress: Progress | null = null;
  for (let step = 0; step < 8; step += 1) {
    const context = await buildContext(database.db, jobId, { now: NOW, attempts: 2 });
    const result = await handler({ ...context, progress });
    results.push(result);
    if (result.kind === "done") break;
    progress = result.progress ?? null;
  }
  return results;
}

const step = async (
  handler: ReturnType<typeof setup>["handler"],
  jobId: string,
  progress: Progress | null = null,
) => {
  const context = await buildContext(database.db, jobId, { now: NOW });
  return handler({ ...context, progress });
};

const rows = (requestId: string) =>
  database.db
    .select({ batchNo: questions.batchNo, level: questions.cognitiveLevel })
    .from(questions)
    .where(eq(questions.generationRequestId, requestId))
    .orderBy(asc(questions.batchNo));

const batchNumbers = async (requestId: string) =>
  (await rows(requestId)).map((row) => row.batchNo);

async function statusOf(requestId: string) {
  const [row] = await database.db
    .select({ status: generationRequests.status })
    .from(generationRequests)
    .where(eq(generationRequests.id, requestId));
  return row.status;
}

const completions = () =>
  database.db
    .select()
    .from(usageEvents)
    .where(eq(usageEvents.event, "generation_completed"));

const spend = (tokens: number, model: string, task: string) =>
  database.db.insert(aiCalls).values({
    ownerId: USER_A,
    task,
    provider: "groq",
    model,
    promptVersion: "seeded@1",
    inputTokens: tokens,
    outputTokens: 0,
    outcome: "ok",
    createdAt: new Date(NOW.getTime() - 5_000),
  });

const forget = () =>
  database.db.delete(aiCalls).where(eq(aiCalls.promptVersion, "seeded@1"));

// As if the step's outcome was never recorded and the job ran again.
const rewind = (requestId: string) =>
  database.db
    .update(generationRequests)
    .set({ status: "running" })
    .where(eq(generationRequests.id, requestId));

const rateLimited = (retryAfterMs: number) =>
  new AiProviderError("rate_limited", "Layanan AI sedang membatasi permintaan.", {
    status: 429,
    retryAfterMs,
  });

describe("the top-up of a short batch", () => {
  it("writes the missing question in one more call", async () => {
    const { requestId, jobId } = await seed(3);
    const { handler, provider } = setup([twoOfThree, batchJson(1)]);

    const first = await step(handler, jobId);
    expect(first).toMatchObject({
      kind: "defer",
      runAfter: NOW,
      resetAttempts: true,
      progress: { step: "batch_saved", done: 2, total: 3 },
    });
    expect(first.progress).not.toHaveProperty("batch");
    const last = await step(handler, jobId, first.progress ?? null);

    expect(last).toMatchObject({ kind: "done", progress: { done: 3, total: 3 } });
    expect(provider.calls).toHaveLength(2);
    expect(await batchNumbers(requestId)).toEqual([1, 1, 2]);
    expect(await statusOf(requestId)).toBe("succeeded");
    const events = await completions();
    expect(events).toHaveLength(1);
    expect(events[0].metadata).toMatchObject({
      requested: 3,
      returned: 3,
      status: "succeeded",
      rejected: 1,
      findings: { key_not_final_answer: 1 },
    });
  });

  it("counts the first call of a short batch in the completion, with none refused", async () => {
    const { jobId } = await seed(3);
    let ticks = 0;
    const clock = () => new Date(NOW.getTime() + 100 * (ticks += 1));
    const offLevel = {
      ...questionJson(1),
      metadata: { difficulty: "sedang", level: "HOTS" },
    };
    // Two questions for three: short, though none of them is refused.
    const { handler } = setup(
      [batchOf(offLevel, questionJson(2)), batchJson(1)],
      false,
      clock,
    );

    await drive(handler, jobId);

    const calls = await database.db.select().from(aiCalls);
    const [event] = await completions();
    expect(calls).toHaveLength(2);
    expect(event.durationMs).toBe(calls[0].latencyMs! + calls[1].latencyMs!);
    expect(event.metadata).toMatchObject({ levelMismatches: 1 });
  });

  it("tells the model the stems already saved, only in the extra call", async () => {
    const { jobId } = await seed(3);
    const { handler, provider } = setup([twoOfThree, batchJson(1)]);

    await drive(handler, jobId);

    const [first, extra] = provider.calls.map((call) => call.prompt);
    expect(first).not.toContain("<<<SOAL_LAMA");
    const listed = extra.split("<<<SOAL_LAMA")[1].split("SOAL_LAMA>>>")[0];
    expect(listed).toContain("- Hitung $1 + 1$.");
    expect(listed).toContain("- Hitung $2 + 2$.");
    expect(listed).not.toContain("Hitung $3 + 3$.");
  });

  it("lists the stems of its own type only", async () => {
    const { jobId } = await seed(5, [
      { type: "short_answer", count: 2 },
      { type: "multiple_choice", count: 3 },
    ]);
    const { handler, provider } = setup([shortBatchJson(2), twoOfThree, batchJson(1)]);

    await drive(handler, jobId);

    const extra = provider.calls[2].prompt;
    expect(extra).toContain("<<<SOAL_LAMA");
    expect(extra).not.toContain("Hitung $101 + 101$.");
  });

  it("counts the listed stems in the quota estimate", async () => {
    const { jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    const spent = await database.db.select().from(aiCalls);
    const used = spent.reduce(
      (sum, row) => sum + (row.inputTokens ?? 0) + (row.outputTokens ?? 0),
      0,
    );
    // Room for the question alone, not for the question and the stems it must not repeat.
    await database.db.insert(aiCalls).values({
      ownerId: USER_A,
      task: "generate_questions",
      provider: "groq",
      model: GENERATE_QUOTA.model,
      promptVersion: "seeded@1",
      inputTokens: GENERATE_QUOTA.perDay - used - estimateBatchTokens(1) - 5,
      outputTokens: 0,
      outcome: "ok",
      createdAt: new Date(NOW.getTime() - 3_600_000),
    });

    const { handler, provider } = setup([batchJson(1)]);
    const result = await step(handler, jobId);

    expect(result.kind).toBe("done");
    expect(provider.calls).toHaveLength(0);
  });

  it("replaces a question that points at a picture it does not have", async () => {
    const { requestId, jobId } = await seed(3);
    const blind = { ...questionJson(3), stem_md: "Perhatikan gambar. Hitung $3 + 3$." };
    const { handler } = setup([
      batchOf(questionJson(1), questionJson(2), blind),
      batchJson(1),
    ]);

    await drive(handler, jobId);

    expect(await rows(requestId)).toHaveLength(3);
    const [event] = await completions();
    expect(event.metadata).toMatchObject({
      rejected: 1,
      findings: { figure_missing: 1 },
    });
  });

  it("never saves more than was asked for", async () => {
    const { requestId, jobId } = await seed(3);
    const { handler } = setup([twoOfThree, batchJson(4)]);

    await drive(handler, jobId);

    expect(await rows(requestId)).toHaveLength(3);
  });

  it.each([
    ["is refused structurally", batchOf(wrong(1))],
    ["is not readable", "bukan JSON"],
    ["gets no answer", new Error("down")],
  ])("ends the request as partial when it %s", async (_, answer) => {
    const { requestId, jobId } = await seed(3);
    const { handler } = setup([twoOfThree, answer, answer]);

    const results = await drive(handler, jobId);

    expect(results).toHaveLength(2);
    expect(results[1]).toMatchObject({ kind: "done", progress: { done: 2 } });
    expect(await rows(requestId)).toHaveLength(2);
    expect(await statusOf(requestId)).toBe("partial");
    const [event] = await completions();
    expect(event.metadata).toMatchObject({ returned: 2, status: "partial" });
  });

  it.each([
    ["saved its question", batchJson(1), 3],
    ["saved nothing", batchOf(wrong(1)), 2],
  ])("is not repeated when the job runs again after it %s", async (_, answer, saved) => {
    const { requestId, jobId } = await seed(3);
    const { handler } = setup([twoOfThree, answer]);
    await drive(handler, jobId);
    await rewind(requestId);

    const again = setup([batchJson(1)]);
    const results = await drive(again.handler, jobId);

    expect(results.at(-1)?.kind).toBe("done");
    expect(again.provider.calls).toHaveLength(0);
    expect(await rows(requestId)).toHaveLength(saved);
  });

  it("is not repeated when the run died in the middle of its call", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    await database.db.insert(aiCalls).values({
      ownerId: USER_A,
      jobId,
      task: "generate_questions",
      provider: "groq",
      model: GENERATE_QUOTA.model,
      promptVersion: "generate-mc.id@4+top-up.2",
      outcome: "error",
      createdAt: NOW,
    });

    const { handler, provider } = setup([batchJson(1)]);
    await drive(handler, jobId);

    expect(provider.calls).toHaveLength(0);
    expect(await statusOf(requestId)).toBe("partial");
  });

  it("is not given to a stimulus set", async () => {
    const { requestId, jobId } = await seed(4, [
      { type: "multiple_choice", count: 4, stimulusSet: true },
    ]);
    const set = JSON.stringify({
      stimulus: { body_md: "Tarif parkir." },
      questions: [1, 2, 3].map((n) => questionJson(n)),
    });
    const { handler, provider } = setup([set, batchJson(1)]);

    const results = await drive(handler, jobId);

    expect(results).toHaveLength(1);
    expect(provider.calls).toHaveLength(1);
    expect(await statusOf(requestId)).toBe("partial");
  });

  it("fills each of two short batches once", async () => {
    const { requestId, jobId } = await seed(10);
    const four = batchOf(...[1, 2, 3, 4].map((n) => questionJson(n)), wrong(5));
    const { handler, provider } = setup([four, four, batchJson(1), batchJson(1)]);

    const results = await drive(handler, jobId);

    expect(provider.calls).toHaveLength(4);
    expect(await batchNumbers(requestId)).toEqual([1, 1, 1, 1, 2, 2, 2, 2, 3, 4]);
    expect(await statusOf(requestId)).toBe("succeeded");
    for (const { progress } of results.slice(1, -1) as { progress: Progress }[]) {
      expect(progress).toMatchObject({ batches: 2, total: 10 });
      expect(progress).not.toHaveProperty("batch");
      expect(progress).not.toHaveProperty("from");
    }
    const [event] = await completions();
    expect(event.metadata).toMatchObject({ returned: 10, rejected: 2 });
  });

  it("is not started for a cancelled request", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    await database.db
      .update(generationRequests)
      .set({ status: "cancelled" })
      .where(eq(generationRequests.id, requestId));

    const { handler, provider } = setup([batchJson(1)]);
    const result = await step(handler, jobId);

    expect(result.kind).toBe("done");
    expect(provider.calls).toHaveLength(0);
    expect(await statusOf(requestId)).toBe("cancelled");
  });

  it("does not wait for tomorrow's quota", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    await spend(GENERATE_QUOTA.perDay - 500, GENERATE_QUOTA.model, "generate_questions");

    const { handler, provider } = setup([batchJson(1)]);
    const result = await step(handler, jobId);

    expect(result.kind).toBe("done");
    expect(provider.calls).toHaveLength(0);
    expect(await statusOf(requestId)).toBe("partial");
  });

  it("waits out a full minute and then writes it", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    await spend(7_900, GENERATE_QUOTA.model, "generate_questions");

    const { handler, provider } = setup([batchJson(1)]);
    const waited = await step(handler, jobId);
    expect(waited).toMatchObject({
      kind: "defer",
      progress: { done: 2, messageKey: "quota_minute" },
    });
    expect(provider.calls).toHaveLength(0);
    await forget();
    await step(handler, jobId);

    expect(await rows(requestId)).toHaveLength(3);
    expect(await statusOf(requestId)).toBe("succeeded");
  });

  it("waits out a short provider limit, not a long one", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);
    const short = setup([rateLimited(60_000), batchJson(1)]);
    expect((await step(short.handler, jobId)).kind).toBe("defer");
    expect((await step(short.handler, jobId)).kind).toBe("done");
    expect(await rows(requestId)).toHaveLength(3);
  });

  it("finishes as partial on a long provider limit", async () => {
    const { requestId, jobId } = await seed(3);
    await step(setup([twoOfThree]).handler, jobId);

    const { handler } = setup([rateLimited(3_600_000)]);
    expect((await step(handler, jobId)).kind).toBe("done");

    expect(await statusOf(requestId)).toBe("partial");
  });

  it("is verified like any batch", async () => {
    const { requestId, jobId } = await seed(3);
    const solve = () => solverPicking("B", "2");
    const { handler } = setup(
      [twoOfThree, solve(), solve(), batchOf(questionJson(5)), solve()],
      true,
    );

    await drive(handler, jobId);

    expect(await database.db.select().from(verificationRuns)).toHaveLength(3);
    const [event] = await completions();
    expect(event.metadata).toMatchObject({
      returned: 3,
      verified: { terverifikasi: 3 },
    });
    expect(await statusOf(requestId)).toBe("succeeded");
  });

  it("is not held back until tomorrow by the cross-check's daily quota", async () => {
    const { requestId, jobId } = await seed(3);
    const solve = () => solverPicking("B", "2");
    const first = setup([twoOfThree, solve(), solve()], true);
    await step(first.handler, jobId);
    await spend(SOLVE_QUOTA.perDay - 100, SOLVE_QUOTA.model, "solve_independent");

    const { handler } = setup([batchOf(questionJson(5))], true);
    const result = await step(handler, jobId);

    expect(result.kind).toBe("done");
    expect(await rows(requestId)).toHaveLength(3);
    expect(await statusOf(requestId)).toBe("succeeded");
  });
});

vi.setConfig({ testTimeout: 60_000 });
