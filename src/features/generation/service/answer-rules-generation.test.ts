// Every isian singkat and uraian the AI writes is saved with an answer rule: the teacher's default
// fitted to the question.
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeProvider, createGateway, defaultRouting } from "@/lib/ai";
import type { FakeResponse } from "@/lib/ai/providers/fake";
import { readAnswerDefaults } from "@/lib/answer-defaults";
import { DEFAULT_ANSWER_RULES, type AnswerRules } from "@/lib/answer-rules";
import {
  aiCalls,
  auditLog,
  cpElements,
  curriculumVersions,
  generationRequests,
  generationRuns,
  jobs,
  learningObjectives,
  profiles,
  questions,
  questionVersions,
  stimuli,
  topics,
  usageEvents,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { createGenerateBatchHandler } from "./generate-batch";
import type { AnyDb } from "./persist";
import { createRegenerateQuestionHandler, requestRegeneration } from "./regenerate";
import {
  batchJson,
  buildContext,
  questionJson,
  seedCurriculum,
  seedGenerationRequest,
  solverPicking,
} from "./test-support";

vi.mock("@/lib/answer-defaults", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/answer-defaults")>();
  return { readAnswerDefaults: vi.fn(actual.readAnswerDefaults) };
});

let database: TestDatabase;
const NOW = new Date("2026-10-11T10:00:00.000Z");

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  vi.mocked(readAnswerDefaults).mockClear();
  const d = database.db;
  await d.delete(verificationRuns);
  await d.delete(questions);
  await d.delete(stimuli);
  await d.delete(generationRuns);
  await d.delete(aiCalls);
  await d.delete(usageEvents);
  await d.delete(auditLog);
  await d.delete(generationRequests);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
  await d.update(profiles).set({ answerDefaults: null });
});

const round = (places: 0 | 1 | 2 | 3): AnswerRules => ({
  exactness: { kind: "round", places },
  unit: "required",
});
const tolerance = (amount: string): AnswerRules => ({
  exactness: { kind: "tolerance", amount },
  unit: "optional",
});

const setDefault = (rules: AnswerRules, userId = USER_A) =>
  database.db
    .update(profiles)
    .set({ answerDefaults: rules })
    .where(eq(profiles.id, userId));

interface Written {
  key: string;
  machine?: string;
  stem?: string;
  accepted?: string[];
  unit?: string;
  // The claim's expected value; the machine value when left out, anything else contradicts it.
  expected?: string;
}

const short = ({
  key,
  machine = "22/3",
  stem,
  accepted = [],
  unit,
  expected,
}: Written) => ({
  stem_md: stem ?? `Tuliskan hasil untuk kunci ${key}.`,
  answer: { display_md: key, machine, ...(unit ? { unit } : {}) },
  accepted,
  explanation_md: "Hitung.",
  steps: ["Satu.", "Dua."],
  verification_claims: [
    { type: "numeric_eval", expression: machine, expected: expected ?? machine },
  ],
  metadata: { difficulty: "sedang" },
});

const essay = (stem: string, machine = "22/3") => ({
  ...short({ key: "Bagi 22 dengan 3.", machine, stem }),
  key_points: ["Membagi.", "Menulis hasil."],
});

const batchOf = (items: unknown[], stimulus?: string) =>
  JSON.stringify({
    ...(stimulus ? { stimulus: { body_md: stimulus } } : {}),
    questions: items,
  });

const solved = (machine: string) =>
  JSON.stringify({ answer: { display_md: machine, machine }, steps: ["Hitung."] });

const gatewayOf = (responses: FakeResponse[]) => {
  const provider = createFakeProvider("groq", responses);
  return {
    provider,
    createGateway: (budget: Parameters<typeof createGateway>[0]["budget"]) =>
      createGateway({ routing: defaultRouting, providers: { groq: provider }, budget }),
  };
};

async function seed(type: string, count: number, stimulusSet = false) {
  const c = await seedCurriculum(database.db);
  const { requestId, jobId } = await seedGenerationRequest(database.db, {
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
      composition: [{ type, count, ...(stimulusSet ? { stimulusSet: true } : {}) }],
      quantity: count,
    },
  });
  return { requestId, jobId };
}

async function generate(jobId: string, responses: FakeResponse[], verify = false) {
  const gateway = gatewayOf(responses);
  const handler = createGenerateBatchHandler({
    db: database.db,
    createGateway: gateway.createGateway,
    now: () => NOW,
    verify,
  });
  await handler(await buildContext(database.db, jobId, { now: NOW }));
  return gateway.provider;
}

const saved = () =>
  database.db
    .select()
    .from(questionVersions)
    .orderBy(asc(questionVersions.versionNo), asc(questionVersions.stemMd));

const ruleByKey = async () =>
  Object.fromEntries(
    (await saved()).map((version) => [
      (version.answer as { display_md: string }).display_md,
      version.answerRules,
    ]),
  );

describe("generate_batch saves the fitted answer rule", () => {
  it("keeps keys rounded to 0 and 1 decimals and still refuses a wrong one", async () => {
    const { jobId } = await seed("short_answer", 3);
    await setDefault(round(2));
    await setDefault(tolerance("9"), USER_B);

    await generate(jobId, [
      batchOf([
        short({ key: "7" }),
        short({ key: "7,3" }),
        short({ key: "8" }),
        // The surplus question that takes the refused one's place.
        short({ key: "5/6", machine: "5/6" }),
      ]),
    ]);

    expect(await ruleByKey()).toEqual({
      "7": round(0),
      "7,3": round(1),
      "5/6": { exactness: { kind: "exact" }, unit: "required" },
    });
    expect(readAnswerDefaults).toHaveBeenCalledTimes(1);
  });

  it("uses the app default for a teacher without one and drops an unrounded form", async () => {
    const { jobId } = await seed("short_answer", 2);
    await setDefault(tolerance("9"), USER_B);

    await generate(jobId, [
      batchOf([
        short({ key: "7,33", accepted: ["7,333", "22/3"] }),
        short({ key: "x + 1", machine: "x + 1" }),
      ]),
    ]);

    expect(await ruleByKey()).toEqual({
      "7,33": round(2),
      "x + 1": DEFAULT_ANSWER_RULES,
    });
    const rounded = (await saved()).find((v) => v.stemMd.endsWith("7,33."))!;
    expect(rounded.parts).toMatchObject({ accepted: ["22/3"] });
  });

  it("refuses a key that does not follow the rounding its question asks for", async () => {
    const { jobId } = await seed("short_answer", 1);
    const stem = "Berapa 22 : 3? Bulatkan sampai satu desimal.";

    await generate(jobId, [
      batchOf([short({ key: "7,33", stem }), short({ key: "7,3", stem })]),
    ]);

    expect(await ruleByKey()).toEqual({ "7,3": round(1) });
  });

  it("stores the teacher's tolerance and optional unit for a number", async () => {
    const { jobId } = await seed("short_answer", 1);
    await setDefault(tolerance("0.5"));

    await generate(jobId, [batchOf([short({ key: "12", machine: "12", unit: "cm" })])]);

    expect(await ruleByKey()).toEqual({ "12": tolerance("0.5") });
  });

  it("rounds an uraian by the default, or as its stem says", async () => {
    const { jobId } = await seed("essay", 2);
    await setDefault(round(2));

    await generate(jobId, [
      batchOf([
        essay("Jelaskan cara menghitung 22 : 3."),
        essay("Hitung 22 : 3, bulatkan sampai satu desimal."),
      ]),
    ]);

    expect((await saved()).map((v) => [v.stemMd, v.answerRules])).toEqual([
      ["Hitung 22 : 3, bulatkan sampai satu desimal.", round(1)],
      ["Jelaskan cara menghitung 22 : 3.", round(2)],
    ]);
  });

  it("gives the questions of a set the rounding its stimulus states", async () => {
    const { jobId } = await seed("short_answer", 3, true);

    await generate(jobId, [
      batchOf(
        ["Satu.", "Dua.", "Tiga."].map((stem) => short({ key: "7,3", stem })),
        "Semua jawaban ditulis sampai satu desimal, dibulatkan.",
      ),
    ]);

    expect((await saved()).map((v) => v.answerRules)).toEqual([
      round(1),
      round(1),
      round(1),
    ]);
  });

  it("saves the other types without a rule and reads no default for them", async () => {
    const { jobId } = await seed("multiple_choice", 2);
    await setDefault(round(2));

    await generate(jobId, [batchJson(2)]);

    expect((await saved()).map((v) => v.answerRules)).toEqual([null, null]);
    expect(readAnswerDefaults).not.toHaveBeenCalled();
  });
});

describe("a replacement is fitted afresh", () => {
  it("in the automatic second try", async () => {
    const { jobId } = await seed("short_answer", 1);
    await setDefault(tolerance("0.5"));
    await generate(jobId, [
      batchOf([short({ key: "12", machine: "12", expected: "99" })]),
    ]);
    await setDefault(round(2));

    // The resumed job checks what was written and replaces the contradicted question.
    await generate(
      jobId,
      [solved("12"), batchOf([short({ key: "7", accepted: ["22/3"] })]), solved("22/3")],
      true,
    );

    expect((await saved()).map((v) => [v.versionNo, v.answerRules])).toEqual([
      [1, tolerance("0.5")],
      [2, round(0)],
    ]);
  });

  it("in a teacher's regeneration", async () => {
    const { requestId, jobId } = await seed("short_answer", 1);
    await setDefault(tolerance("0.5"));
    await generate(jobId, [batchOf([short({ key: "12", machine: "12" })])]);
    await database.db.update(jobs).set({ status: "succeeded" }).where(eq(jobs.id, jobId));
    await setDefault(tolerance("0.25"));
    const [question] = await database.db
      .select({ id: questions.id })
      .from(questions)
      .where(eq(questions.generationRequestId, requestId));
    const db = database.db as unknown as AnyDb;
    const asked = await requestRegeneration(db, {
      ownerId: USER_A,
      questionId: question.id,
      hint: null,
      now: NOW,
    });
    if (!asked.ok) throw new Error(asked.error.reason);

    const gateway = gatewayOf([
      batchOf([short({ key: "15", machine: "15" })]),
      solved("15"),
    ]);
    const handler = createRegenerateQuestionHandler({
      db,
      createGateway: gateway.createGateway,
      now: () => NOW,
    });
    await handler(await buildContext(database.db, asked.data.jobId, { now: NOW }));

    expect((await saved()).map((v) => [v.versionNo, v.answerRules])).toEqual([
      [1, tolerance("0.5")],
      [2, tolerance("0.25")],
    ]);
  });

  it("without a rule for multiple choice", async () => {
    const { jobId } = await seed("multiple_choice", 1);
    await setDefault(round(2));
    const contradicted = {
      ...questionJson(1),
      verification_claims: [{ type: "numeric_eval", expression: "1+1", expected: "99" }],
    };

    await generate(
      jobId,
      [
        batchOf([contradicted]),
        solverPicking("B", "2"),
        batchOf([questionJson(5)]),
        solverPicking("B", "10"),
      ],
      true,
    );

    expect((await saved()).map((v) => [v.versionNo, v.answerRules])).toEqual([
      [1, null],
      [2, null],
    ]);
    expect(readAnswerDefaults).not.toHaveBeenCalled();
  });
});
