// The background check of an own question: the independent solve of a generated question, run once
// for the version that was saved.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import {
  AiProviderError,
  createGateway,
  defaultRouting,
  type TokenBudget,
} from "@/lib/ai";
import {
  aiCalls,
  assessmentItems,
  assessments,
  assessmentSections,
  cpElements,
  curriculumVersions,
  jobs,
  learningObjectives,
  questions,
  questionVersions,
  topics,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import {
  addItems,
  checkApproval,
  createAssessment,
  loadSnapshot,
  type AssessmentDb,
} from "@/features/assessments";
import { ASSESSMENT_INPUT } from "@/features/assessments/test-support";
import { bankQuerySchema, getBankList, restoreVersion } from "@/features/bank";
import { seedCurriculum, SOLVE_QUOTA, type AnyDb } from "@/features/generation";
import type { EditInput, McEditInput } from "../schema/edit-input";
import { createOwnQuestion } from "./create-own-question";
import { editQuestion } from "./edit-question";
import {
  confirmOwnKey,
  createOwnCheckHandler,
  getOwnCheck,
  OWN_CHECK_DAILY_LIMIT,
  OWN_CHECK_JOB,
  queueOwnCheck,
  recheckOwnQuestion,
} from "./own-check";

let database: TestDatabase;
let topicId: string;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const db = () => database.db as unknown as AnyDb;

const options = (texts: string[]) =>
  texts.map((textMd, i) => ({ label: (["A", "B", "C", "D"] as const)[i], textMd }));

const MC: McEditInput = {
  stemMd: "Berapa 12 + 12?",
  options: options(["24", "26", "28", "30"]),
  correctLabel: "B",
  answerDisplayMd: "26",
  explanationMd: "Rahasia: jawabannya dua puluh enam.",
  steps: [],
  level: null,
};

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  const d = database.db;
  await d.delete(verificationRuns);
  await d.delete(assessmentItems);
  await d.delete(assessmentSections);
  await d.delete(assessments);
  await d.delete(questions);
  await d.delete(aiCalls);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
  topicId = (await seedCurriculum(database.db)).topicId;
});

async function save(
  content: EditInput = MC,
  { ownerId = USER_A, note }: { ownerId?: string; note?: string } = {},
) {
  const result = await createOwnQuestion(db(), {
    ownerId,
    questionId: crypto.randomUUID(),
    grade: 8,
    topicId,
    difficulty: "sedang",
    content,
    note,
    afterSave: async (tx, saved) => {
      await queueOwnCheck(tx, { ...saved, now: NOW });
    },
    now: NOW,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
}

const solved = (correctLabel: string | null, machine: string) =>
  JSON.stringify({
    correctLabel,
    answer: { display_md: machine, machine },
    steps: ["Dihitung."],
  });

interface Call {
  system: string;
  prompt: string;
  model: string;
}

function solver(answer: string | Error | (() => Promise<string>)) {
  const calls: Call[] = [];
  const gatewayFor = (budget: TokenBudget) =>
    createGateway({
      routing: defaultRouting,
      budget,
      providers: {
        groq: {
          name: "groq",
          complete: async (model: string, system: string, prompt: string) => {
            calls.push({ model, system, prompt });
            if (answer instanceof Error) throw answer;
            const text = typeof answer === "string" ? answer : await answer();
            return { text, usage: { inputTokens: 100, outputTokens: 50 } };
          },
        },
      },
    });
  return { calls, gatewayFor };
}

const allJobs = () => database.db.select().from(jobs).orderBy(asc(jobs.createdAt));

async function run(
  gatewayFor: (budget: TokenBudget) => ReturnType<typeof createGateway>,
  job?: typeof jobs.$inferSelect,
) {
  const target = job ?? (await allJobs()).at(-1);
  if (!target) throw new Error("no job");
  const handler = createOwnCheckHandler({
    db: db(),
    gatewayFor: (budget) => gatewayFor(budget),
    now: () => at(1),
  });
  const result = await handler({
    job: { ...target, lockToken: crypto.randomUUID() },
    ownerId: target.ownerId,
    progress: null,
    correlationId: target.correlationId,
    deadline: at(5).getTime(),
  });
  // As the runner leaves it.
  if (result.kind === "done") {
    await database.db
      .update(jobs)
      .set({ status: "succeeded" })
      .where(eq(jobs.id, target.id));
  }
  return result;
}

const runsOf = (versionId: string) =>
  database.db
    .select()
    .from(verificationRuns)
    .where(eq(verificationRuns.questionVersionId, versionId))
    .orderBy(asc(verificationRuns.createdAt));

const stateOf = (questionId: string, ownerId = USER_A) =>
  getOwnCheck(db(), { ownerId, questionId, now: at(2) });

describe("queueing the check of an own question", () => {
  it("hands each saved question over once, two saves in a row too", async () => {
    const first = await save();
    const second = await save();
    const queued = await allJobs();
    expect(queued.map((job) => [job.type, job.ownerId, job.payload])).toEqual(
      expect.arrayContaining([
        [
          OWN_CHECK_JOB,
          USER_A,
          { questionId: first.questionId, versionId: first.versionId },
        ],
        [
          OWN_CHECK_JOB,
          USER_A,
          { questionId: second.questionId, versionId: second.versionId },
        ],
      ]),
    );
    expect(queued).toHaveLength(2);
    expect(await stateOf(first.questionId)).toMatchObject({ state: "checking" });
  });

  it("does not send a contradicted question saved with a note", async () => {
    const { questionId } = await save(
      { ...MC, options: options(["26", "26", "28", "30"]) },
      { note: "Sengaja: soal jebakan." },
    );
    expect(await allJobs()).toEqual([]);
    expect(await stateOf(questionId)).toEqual({
      state: "confirmed",
      note: "Sengaja: soal jebakan.",
      sentence: null,
      ai: false,
      faults: expect.any(Array) as string[],
    });
  });

  it("does not send an uraian with no final answer to compare", async () => {
    const essay = {
      type: "essay" as const,
      stemMd: "Jelaskan arti gradien.",
      answerDisplayMd: "Kemiringan sebuah garis.",
      keyPoints: ["Menyebut kemiringan", "Memberi contoh"],
      explanationMd: "",
      steps: [],
    };
    await save(essay);
    expect(await allJobs()).toEqual([]);
    await save({ ...essay, answerDisplayMd: "24" });
    expect(await allJobs()).toHaveLength(1);
  });

  it(
    "stops at 15 a day per teacher and says so",
    async () => {
      expect(OWN_CHECK_DAILY_LIMIT).toBe(15);
      for (let i = 0; i < OWN_CHECK_DAILY_LIMIT; i += 1) await save();
      const over = await save();
      expect(await allJobs()).toHaveLength(OWN_CHECK_DAILY_LIMIT);
      expect(await stateOf(over.questionId)).toEqual({ state: "cap" });
      await save(MC, { ownerId: USER_B });
      expect(await allJobs()).toHaveLength(OWN_CHECK_DAILY_LIMIT + 1);
      expect(
        await recheckOwnQuestion(db(), {
          ownerId: USER_A,
          questionId: over.questionId,
          now: at(2),
        }),
      ).toBe("cap");
      // A run that ended without reaching the model is given back.
      await database.db.update(jobs).set({ status: "succeeded" });
      expect(await stateOf(over.questionId)).toEqual({ state: "never" });
    },
    DB_TEST_TIMEOUT,
  );
});

describe("checking an own question", () => {
  it("marks an agreeing answer as cross-checked, without sending the key", async () => {
    const { questionId, versionId } = await save();
    const { calls, gatewayFor } = solver(solved("B", "26"));
    expect(await run(gatewayFor)).toMatchObject({ kind: "done" });

    expect(calls).toHaveLength(1);
    expect(calls[0].model).toBe(SOLVE_QUOTA.model);
    expect(calls[0].prompt).toContain("Berapa 12 + 12?");
    expect(calls[0].prompt).not.toContain("Rahasia");
    expect(calls[0].prompt).not.toMatch(/kunci/i);

    const runs = await runsOf(versionId);
    expect(runs).toHaveLength(2);
    expect(runs[1]).toMatchObject({
      status: "dicek_silang_ai",
      ownerId: USER_A,
      crossCheck: { verdict: "agree", provider: "groq" },
    });
    const [job] = await allJobs();
    expect(await database.db.select().from(aiCalls)).toMatchObject([
      {
        ownerId: USER_A,
        jobId: job.id,
        task: "check_own_question",
        outcome: "ok",
        inputTokens: 100,
        outputTokens: 50,
        errorCode: null,
      },
    ]);
    expect(await stateOf(questionId)).toEqual({ state: "agreed" });
    const list = await getBankList(db(), {
      ownerId: USER_A,
      query: bankQuerySchema.parse({}),
    });
    expect(list.items.map((item) => item.status)).toEqual(["dicek_silang"]);
  });

  it("keeps a disagreement in the bank and says what the app got", async () => {
    const { questionId, versionId } = await save();
    await run(solver(solved("A", "24")).gatewayFor);
    expect((await runsOf(versionId))[1]).toMatchObject({
      status: "ketidaksesuaian",
      checks: expect.arrayContaining([
        {
          type: "cross_check",
          status: "fail",
          detail: "Aplikasi mendapat 24, kunci Anda 26.",
        },
      ]) as unknown,
    });
    const [question] = await database.db.select().from(questions);
    expect(question).toMatchObject({ status: "approved", approvalOverride: null });
    expect(question.bankedAt).not.toBeNull();
    expect(await stateOf(questionId)).toEqual({
      state: "disagreed",
      sentence: "Aplikasi mendapat 24, kunci Anda 26.",
    });
  });

  it("blocks the approval of an assessment that already holds it", async () => {
    const { questionId } = await save();
    const tx = database.db as unknown as AssessmentDb;
    const created = await createAssessment(tx, {
      ownerId: USER_A,
      input: ASSESSMENT_INPUT,
    });
    if (!created.ok) throw new Error(created.error);
    await addItems(tx, {
      ownerId: USER_A,
      assessmentId: created.data.id,
      sectionId: created.data.sectionId,
      questionIds: [questionId],
    });
    const problems = async () => {
      const loaded = await loadSnapshot(tx, {
        ownerId: USER_A,
        assessmentId: created.data.id,
      });
      if (!loaded) throw new Error("no snapshot");
      const gate = checkApproval(loaded.snapshot);
      return gate.ok ? [] : gate.error.map((problem) => problem.code);
    };
    expect(await problems()).toEqual([]);
    await run(solver(solved("A", "24")).gatewayFor);
    expect(await problems()).toEqual(["mismatch"]);
  });

  it("says when no choice holds the app's answer", async () => {
    const { questionId } = await save();
    await run(solver(solved(null, "2.5")).gatewayFor);
    expect(await stateOf(questionId)).toMatchObject({
      sentence: "Aplikasi mendapat 2,5, kunci Anda 26.",
    });
  });

  it("compares a key typed as a fraction", async () => {
    const { questionId } = await save({
      ...MC,
      options: options(["$\\frac{1}{4}$", "$\\frac{3}{4}$", "1", "2"]),
    });
    await run(solver(solved("B", "3/4")).gatewayFor);
    expect(await stateOf(questionId)).toEqual({ state: "agreed" });
  });

  it("leaves a question to review when the answer cannot be read", async () => {
    const { questionId, versionId } = await save();
    const { calls, gatewayFor } = solver("bukan json");
    expect(await run(gatewayFor)).toMatchObject({ kind: "done" });
    // One repair, then no more.
    expect(calls).toHaveLength(2);
    expect((await runsOf(versionId))[1]).toMatchObject({
      status: "belum_dapat_diverifikasi",
      crossCheck: { verdict: "unknown", reason: "unavailable" },
    });
    expect(await database.db.select().from(aiCalls)).toMatchObject([
      { outcome: "error", errorCode: "invalid_output" },
    ]);
    expect(await stateOf(questionId)).toEqual({ state: "failed" });
  });

  it("is run again on request after a failure", async () => {
    const { questionId, versionId } = await save();
    await run(solver(new Error("down")).gatewayFor);
    const input = { ownerId: USER_A, questionId, now: at(2) };
    expect(await recheckOwnQuestion(db(), input)).toBe("queued");
    expect(await recheckOwnQuestion(db(), input)).toBe("skipped");
    expect(await recheckOwnQuestion(db(), { ...input, ownerId: USER_B })).toBe("skipped");
    await run(solver(solved("B", "26")).gatewayFor);
    expect((await runsOf(versionId)).at(-1)?.status).toBe("dicek_silang_ai");
  });

  it("calls the model once when the job runs twice", async () => {
    const { versionId } = await save();
    const { calls, gatewayFor } = solver(solved("B", "26"));
    const [job] = await allJobs();
    await run(gatewayFor, job);
    await run(gatewayFor, job);
    expect(calls).toHaveLength(1);
    expect(await runsOf(versionId)).toHaveLength(2);
  });

  it("does not put an old result on a version edited meanwhile", async () => {
    const { questionId, versionId } = await save();
    const [first] = await allJobs();
    let newVersion = "";
    await run(
      solver(async () => {
        const edited = await editQuestion(db(), {
          ownerId: USER_A,
          questionId,
          expectedRowVersion: 1,
          content: { ...MC, stemMd: "Berapa 13 + 13?" },
          now: at(1),
        });
        if (edited.ok) newVersion = edited.data.versionId;
        return solved("B", "26");
      }).gatewayFor,
      first,
    );
    expect(newVersion).not.toBe("");
    expect(await runsOf(versionId)).toHaveLength(1);
    expect(await runsOf(newVersion)).toHaveLength(1);
    expect((await allJobs()).map((job) => job.payload)).toContainEqual({
      questionId,
      versionId: newVersion,
    });
  });

  it.each([
    ["moved to the trash", () => database.db.update(questions).set({ deletedAt: NOW })],
    ["purged", () => database.db.delete(questions)],
  ])("writes nothing for a question %s meanwhile", async (_name, remove) => {
    await save();
    const before = (await database.db.select().from(verificationRuns)).length;
    const result = await run(
      solver(async () => {
        await remove();
        return solved("B", "26");
      }).gatewayFor,
    );
    expect(result).toMatchObject({ kind: "done" });
    expect(
      (await database.db.select().from(verificationRuns)).length,
    ).toBeLessThanOrEqual(before);
  });

  it("does nothing for an account deleted before it runs", async () => {
    await save();
    const [job] = await allJobs();
    await database.db.delete(questions);
    await database.db.delete(jobs);
    const { calls, gatewayFor } = solver(solved("B", "26"));
    expect(await run(gatewayFor, job)).toMatchObject({ kind: "done" });
    expect(calls).toEqual([]);
    expect(await database.db.select().from(aiCalls)).toEqual([]);
  });

  it("does not wait for a day whose budget is gone", async () => {
    const { questionId, versionId } = await save();
    const [job] = await allJobs();
    await database.db.insert(aiCalls).values({
      ownerId: USER_B,
      task: "solve_independent",
      provider: "groq",
      model: SOLVE_QUOTA.model,
      promptVersion: "x",
      inputTokens: SOLVE_QUOTA.perDay,
      outputTokens: 0,
      outcome: "ok",
      createdAt: NOW,
    });
    const { calls, gatewayFor } = solver(solved("B", "26"));
    expect(await run(gatewayFor, job)).toMatchObject({ kind: "done" });
    expect(calls).toEqual([]);
    expect(await stateOf(questionId)).toEqual({ state: "failed" });

    // Another try so soon would only add one more of the same.
    const retry = (minutes: number) =>
      recheckOwnQuestion(db(), { ownerId: USER_A, questionId, now: at(minutes) });
    expect(await retry(2)).toBe("budget");
    expect(await allJobs()).toHaveLength(1);

    expect(await retry(7)).toBe("queued");
    await run(gatewayFor);
    expect(await runsOf(versionId)).toHaveLength(2);
    expect(await retry(8)).toBe("budget");
    expect(await stateOf(questionId)).toEqual({ state: "failed" });
  });

  it("records one failure of the service however often it is tried", async () => {
    const { questionId, versionId } = await save();
    await run(solver(new Error("down")).gatewayFor);
    const input = { ownerId: USER_A, questionId, now: at(2) };
    expect(await recheckOwnQuestion(db(), input)).toBe("queued");
    await run(solver(new Error("down")).gatewayFor);
    expect(await runsOf(versionId)).toHaveLength(2);
  });

  it("waits out a rate limit without writing a result", async () => {
    const { versionId } = await save();
    const result = await run(
      solver(new AiProviderError("rate_limited", "429")).gatewayFor,
    );
    expect(result).toMatchObject({ kind: "defer" });
    expect(await runsOf(versionId)).toHaveLength(1);
  });

  it("queues after an edit of the maths only, or of an unchecked question", async () => {
    const { questionId } = await save();
    await run(solver(solved("B", "26")).gatewayFor);
    const edit = (content: McEditInput, expectedRowVersion: number) =>
      editQuestion(db(), {
        ownerId: USER_A,
        questionId,
        expectedRowVersion,
        content,
        now: at(2),
      });
    await edit({ ...MC, explanationMd: "Lain." }, 1);
    expect(await allJobs()).toHaveLength(1);
    await edit({ ...MC, stemMd: "Berapa 13 + 13?" }, 2);
    expect(await allJobs()).toHaveLength(2);
  });

  it("queues after restoring a version that was never checked", async () => {
    const { questionId, versionId } = await save();
    await database.db.update(jobs).set({ status: "succeeded" });
    await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: 1,
      content: { ...MC, stemMd: "Berapa 13 + 13?" },
      now: at(2),
    });
    const restored = await restoreVersion(db(), {
      ownerId: USER_A,
      questionId,
      versionId,
      expectedRowVersion: 2,
      now: at(3),
    });
    if (!restored.ok) throw new Error(restored.error);
    const [current] = await database.db
      .select()
      .from(questionVersions)
      .where(eq(questionVersions.id, restored.data.versionId));
    expect((await allJobs()).map((job) => job.payload)).toContainEqual({
      questionId,
      versionId: current.id,
    });
  });
});

describe("keeping the key of an own question the check disagrees with", () => {
  const NOTE = "Sudah saya hitung ulang, kunci benar.";
  const SENTENCE = "Aplikasi mendapat 24, kunci Anda 26.";

  async function disagreed() {
    const saved = await save();
    await run(solver(solved("A", "24")).gatewayFor);
    return saved;
  }
  const questionOf = async (questionId: string) =>
    (await database.db.select().from(questions).where(eq(questions.id, questionId)))[0];
  const confirm = async (
    target: { questionId: string; versionId: string },
    over: Partial<Parameters<typeof confirmOwnKey>[1]> = {},
  ) =>
    confirmOwnKey(db(), {
      ownerId: USER_A,
      questionId: target.questionId,
      versionId: target.versionId,
      rowVersion: (await questionOf(target.questionId)).rowVersion,
      note: NOTE,
      now: at(3),
      ...over,
    });
  async function assessmentWith(questionId: string) {
    const tx = database.db as unknown as AssessmentDb;
    const created = await createAssessment(tx, {
      ownerId: USER_A,
      input: ASSESSMENT_INPUT,
    });
    if (!created.ok) throw new Error(created.error);
    await addItems(tx, {
      ownerId: USER_A,
      assessmentId: created.data.id,
      sectionId: created.data.sectionId,
      questionIds: [questionId],
    });
    return async () => {
      const loaded = await loadSnapshot(tx, {
        ownerId: USER_A,
        assessmentId: created.data.id,
      });
      if (!loaded) throw new Error("no snapshot");
      const gate = checkApproval(loaded.snapshot);
      return gate.ok ? [] : gate.error.map((problem) => problem.code);
    };
  }

  it("stores the note for this version and lets an assessment be approved", async () => {
    const target = await disagreed();
    const problems = await assessmentWith(target.questionId);
    expect(await problems()).toEqual(["mismatch"]);
    const before = await questionOf(target.questionId);

    expect(await confirm(target, { note: `  ${NOTE}  ` })).toBe("saved");

    const after = await questionOf(target.questionId);
    expect(after).toMatchObject({
      approvalOverride: {
        note: NOTE,
        versionId: target.versionId,
        at: at(3).toISOString(),
      },
      rowVersion: before.rowVersion + 1,
      status: "approved",
      approvedVersionId: target.versionId,
    });
    expect(await problems()).toEqual([]);
    expect(await stateOf(target.questionId)).toEqual({
      state: "confirmed",
      note: NOTE,
      sentence: SENTENCE,
      ai: true,
    });
    // What the check found is not rewritten.
    expect((await runsOf(target.versionId)).at(-1)?.status).toBe("ketidaksesuaian");
  });

  it("drops it when a later edit makes a new version", async () => {
    const target = await disagreed();
    await confirm(target);
    const edited = await editQuestion(db(), {
      ownerId: USER_A,
      questionId: target.questionId,
      expectedRowVersion: (await questionOf(target.questionId)).rowVersion,
      content: { ...MC, stemMd: "Berapa 13 + 13?" },
      now: at(4),
    });
    expect(edited.ok).toBe(true);
    expect((await questionOf(target.questionId)).approvalOverride).toBeNull();
    expect(await stateOf(target.questionId)).toMatchObject({ state: "checking" });
  });

  it.each(["", "pendek", "x".repeat(501)])("refuses the note %j", async (note) => {
    const target = await disagreed();
    expect(await confirm(target, { note })).toBe("invalid_note");
    expect((await questionOf(target.questionId)).approvalOverride).toBeNull();
  });

  it("is refused for another teacher, version or row version", async () => {
    const target = await disagreed();
    const { rowVersion } = await questionOf(target.questionId);
    expect(await confirm(target, { ownerId: USER_B })).toBe("not_found");
    expect(await confirm(target, { versionId: crypto.randomUUID() })).toBe("conflict");
    expect(await confirm(target, { rowVersion: rowVersion - 1 })).toBe("conflict");
    expect((await questionOf(target.questionId)).approvalOverride).toBeNull();
  });

  it.each([
    ["in the trash", { deletedAt: NOW }, "not_found"],
    ["not in the bank", { bankedAt: null }, "conflict"],
    ["generated", { origin: "imported" }, "not_found"],
  ])("is refused for a question %s", async (_name, change, expected) => {
    const target = await disagreed();
    await database.db
      .update(questions)
      .set(change)
      .where(eq(questions.id, target.questionId));
    expect(await confirm(target)).toBe(expected);
    expect((await questionOf(target.questionId)).approvalOverride).toBeNull();
  });

  it.each([
    ["agrees", solved("B", "26")],
    ["is unclear", "bukan json"],
  ])("is refused when the check %s", async (_name, answer) => {
    const target = await save();
    await run(solver(answer).gatewayFor);
    expect(await confirm(target)).toBe("conflict");
    expect((await questionOf(target.questionId)).approvalOverride).toBeNull();
  });

  it("is offered again for a restored version that contradicts", async () => {
    const target = await save(
      { ...MC, options: options(["26", "26", "28", "30"]) },
      { note: "Sengaja: soal jebakan." },
    );
    const edited = await editQuestion(db(), {
      ownerId: USER_A,
      questionId: target.questionId,
      expectedRowVersion: 1,
      content: { ...MC, stemMd: "Berapa 13 + 13?" },
      now: at(1),
    });
    expect(edited.ok).toBe(true);
    const restored = await restoreVersion(db(), {
      ownerId: USER_A,
      questionId: target.questionId,
      versionId: target.versionId,
      expectedRowVersion: (await questionOf(target.questionId)).rowVersion,
      now: at(4),
    });
    if (!restored.ok) throw new Error(restored.error);
    expect(await stateOf(target.questionId)).toEqual({
      state: "mismatch",
      faults: expect.any(Array) as string[],
    });
  });
});

describe("a structural fault beside an earlier check without an answer", () => {
  it.each([
    ["was unavailable", new Error("down")],
    ["gave no clear answer", "bukan json"],
  ])("is not checked again when the AI %s", async (_name, answer) => {
    const { questionId } = await save();
    await run(solver(answer).gatewayFor);
    const edited = await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: 1,
      content: { ...MC, options: options(["24", "26", "28", "28"]) },
      now: at(1),
    });
    expect(edited.ok ? null : edited.error.code).toBe("findings");
    const saved = await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: 1,
      content: { ...MC, options: options(["24", "26", "28", "28"]) },
      note: "Sengaja: soal jebakan.",
      now: at(1),
    });
    if (!saved.ok) throw new Error(saved.error.code);

    // Neither the save nor a request sends it: an agreeing answer would hide the fault.
    expect(await allJobs()).toHaveLength(1);
    const input = { ownerId: USER_A, questionId, now: at(2) };
    expect(await recheckOwnQuestion(db(), input)).toBe("skipped");
    expect(await stateOf(questionId)).toEqual({
      state: "confirmed",
      note: "Sengaja: soal jebakan.",
      sentence: null,
      ai: false,
      faults: expect.any(Array) as string[],
    });
    await database.db.update(questions).set({ approvalOverride: null });
    expect(await stateOf(questionId)).toEqual({
      state: "mismatch",
      faults: expect.any(Array) as string[],
    });
  });
});

describe("repairing what made the check disagree", () => {
  const SHORT = {
    type: "short_answer" as const,
    stemMd: "Berapa 12 + 12?",
    answerDisplayMd: "26",
    unit: "",
    accepted: [] as string[],
    explanationMd: "",
    steps: [],
    level: null,
  };
  const TWO_TIER = {
    ...MC,
    type: "two_tier" as const,
    reasonOptions: options(["satu", "dua", "tiga", "empat"]),
    reasonLabel: "A" as const,
  };
  const COMPLEX = {
    type: "complex_choice" as const,
    variant: "true_false" as const,
    stemMd: "Benar atau salah?",
    statements: [
      { textMd: "2 prima", correct: true },
      { textMd: "4 prima", correct: false },
      { textMd: "5 prima", correct: true },
    ],
    explanationMd: "",
    steps: [],
    level: null,
  };

  async function disagreed(content: EditInput, answer: object) {
    const saved = await save(content);
    await run(solver(JSON.stringify(answer)).gatewayFor);
    expect(await stateOf(saved.questionId)).toMatchObject({ state: "disagreed" });
    return saved;
  }
  const edit = (questionId: string, content: EditInput) =>
    editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: 1,
      content,
      now: at(2),
    });
  const answered = (correctLabel: string | null, machine: string) => ({
    correctLabel,
    answer: { display_md: machine, machine },
    steps: ["Dihitung."],
  });

  it.each<[string, EditInput, object, EditInput]>([
    [
      "an accepted form of an isian singkat",
      SHORT,
      answered(null, "24"),
      { ...SHORT, accepted: ["26,0"] },
    ],
    [
      "an option that is not the key",
      MC,
      answered(null, "24"),
      { ...MC, options: options(["25", "26", "28", "30"]) },
    ],
    [
      "an option of the answer tier",
      TWO_TIER,
      { ...answered("A", "24"), reasonLabel: "A" },
      { ...TWO_TIER, options: options(["25", "26", "28", "30"]) },
    ],
    [
      "a reason that is not the key",
      TWO_TIER,
      { ...answered("A", "24"), reasonLabel: "A" },
      { ...TWO_TIER, reasonOptions: options(["satu", "lima", "tiga", "empat"]) },
    ],
    [
      "the text of a statement",
      COMPLEX,
      { truths: [false, false, true], steps: ["Dinilai."] },
      {
        ...COMPLEX,
        statements: [
          { textMd: "3 prima", correct: true },
          ...COMPLEX.statements.slice(1),
        ],
      },
    ],
  ])("asks again after a change to %s", async (_name, content, answer, repaired) => {
    const { questionId } = await disagreed(content, answer);
    const edited = await edit(questionId, repaired);
    expect(edited.ok ? edited.data.status : edited.error).not.toBe("ketidaksesuaian");
    expect(edited.ok).toBe(true);
    expect(await allJobs()).toHaveLength(2);
    expect(await stateOf(questionId)).toMatchObject({ state: "checking" });
  });

  it.each<[string, EditInput, object]>([
    ["pilihan ganda", MC, answered(null, "24")],
    ["beralasan", TWO_TIER, { ...answered(null, "24"), reasonLabel: "A" }],
    ["PG kompleks", COMPLEX, { truths: [false, false, true], steps: ["Dinilai."] }],
  ])("reads an untouched %s as untouched", async (_name, content, answer) => {
    const { questionId } = await disagreed(content, answer);
    const edited = await edit(questionId, { ...content, level: "hots" });
    expect(edited.ok ? null : edited.error.code).toBe("findings");
  });

  it.each([
    ["the Pembahasan", { ...SHORT, explanationMd: "Jumlahkan." }],
    ["the level", { ...SHORT, level: "hots" as const }],
    ["nothing", SHORT],
  ])("keeps the disagreement after a change to %s", async (_name, changed) => {
    const { questionId } = await disagreed(SHORT, answered(null, "24"));
    const edited = await edit(questionId, changed);
    expect(edited.ok ? null : edited.error.code).toBe("findings");
    expect(await allJobs()).toHaveLength(1);
  });

  it("shows a structural fault beside an earlier disagreement", async () => {
    const { questionId, versionId } = await disagreed(MC, answered("A", "24"));
    const [run] = (await runsOf(versionId)).slice(-1);
    await database.db.insert(verificationRuns).values({
      ownerId: USER_A,
      questionVersionId: versionId,
      verifierVersion: run.verifierVersion,
      status: "ketidaksesuaian",
      checks: [{ type: "mc_duplicate", status: "fail", detail: "Pilihan sama." }],
      crossCheck: run.crossCheck,
      createdAt: at(10),
    });
    expect(await stateOf(questionId)).toEqual({
      state: "mismatch",
      faults: ["Pilihan sama."],
    });
  });
});

describe("a solver that names the key but works out another value", () => {
  const keyed = (key: string) => ({ ...MC, options: options(["1", key, "2", "7"]) });

  async function checked(key: string, machine: string) {
    const saved = await save(keyed(key));
    await run(solver(solved("B", machine)).gatewayFor);
    return stateOf(saved.questionId);
  }

  it.each([
    ["$\\frac{3}{4}$", "0.5"],
    ["12 cm", "14"],
    ["$\\sqrt{16}$", "5"],
  ])("does not confirm the key %j with %j", async (key, machine) => {
    expect(await checked(key, machine)).toEqual({ state: "unclear" });
  });

  it.each([
    ["$\\frac{3}{4}$", "0.75"],
    ["12 cm", "12"],
    ["$\\sqrt{16}$", "4"],
    ["25%", "0.25"],
    ["segitiga siku-siku", "3"],
  ])("still confirms the key %j with %j", async (key, machine) => {
    expect(await checked(key, machine)).toEqual({ state: "agreed" });
  });
});

describe("the check of an own question with an answer rule", () => {
  const SHORT: EditInput = {
    type: "short_answer",
    stemMd: "Berapa hasil 22 : 3?",
    answerDisplayMd: "7,3",
    unit: "",
    accepted: [],
    explanationMd: "Hitung.",
    steps: [],
  };

  // Versions are immutable: the rule arrives with a new one.
  async function addRule(questionId: string) {
    const [row] = await database.db
      .select()
      .from(questionVersions)
      .where(eq(questionVersions.questionId, questionId));
    const id = crypto.randomUUID();
    await database.db.insert(questionVersions).values({
      ...row,
      id,
      versionNo: 2,
      answerRules: { exactness: { kind: "round", places: 1 }, unit: "required" },
    });
    await database.db
      .update(questions)
      .set({ currentVersionId: id, approvedVersionId: id })
      .where(eq(questions.id, questionId));
  }

  it.each([
    [false, "disagreed"],
    [true, "agreed"],
  ])("with the rule %s, a longer value of the typed key is %s", async (ruled, state) => {
    const { questionId } = await save(SHORT);
    if (ruled) {
      await addRule(questionId);
      await queueOwnCheck(db(), { ownerId: USER_A, questionId, now: at(1) });
    }
    await run(solver(solved(null, "7.3333")).gatewayFor);
    expect((await stateOf(questionId)).state).toBe(state);
  });
});
