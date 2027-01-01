// The answer rule of a question the teacher writes.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  cpElements,
  curriculumVersions,
  learningObjectives,
  profiles,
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
import { seedCurriculum, type AnyDb } from "@/features/generation";
import { DEFAULT_ANSWER_RULES, type AnswerRules } from "@/lib/answer-rules";
import type {
  EditInput,
  EssayEditInput,
  ShortAnswerEditInput,
} from "../schema/edit-input";
import { createOwnQuestion, type CreateOwnInput } from "./create-own-question";

let database: TestDatabase;
let curriculum: Awaited<ReturnType<typeof seedCurriculum>>;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const db = () => database.db as unknown as AnyDb;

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
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
  await d.update(profiles).set({ answerDefaults: null });
  curriculum = await seedCurriculum(database.db);
});

const round = (places: 0 | 1 | 2 | 3): AnswerRules => ({
  exactness: { kind: "round", places },
  unit: "required",
});
const NEAR: AnswerRules = {
  exactness: { kind: "tolerance", amount: "0.5" },
  unit: "optional",
};

const setDefault = (rules: AnswerRules, userId = USER_A) =>
  database.db
    .update(profiles)
    .set({ answerDefaults: rules })
    .where(eq(profiles.id, userId));

const SHORT: ShortAnswerEditInput = {
  type: "short_answer",
  stemMd: "Berapakah $22 : 3$?",
  answerDisplayMd: "22/3",
  unit: "",
  accepted: [],
  explanationMd: "",
  steps: [],
};

const ESSAY: EssayEditInput = {
  type: "essay",
  stemMd: "Berapakah $22 : 3$? Jelaskan.",
  answerDisplayMd: "7,33",
  keyPoints: ["Menulis pembagian.", "Menghitung hasil."],
  explanationMd: "",
  steps: [],
};

const create = (content: EditInput, overrides: Partial<CreateOwnInput> = {}) =>
  createOwnQuestion(db(), {
    ownerId: USER_A,
    questionId: crypto.randomUUID(),
    grade: 8,
    topicId: curriculum.topicId,
    difficulty: "sedang",
    content,
    now: NOW,
    ...overrides,
  });

async function saved(content: EditInput, overrides: Partial<CreateOwnInput> = {}) {
  const result = await create(content, overrides);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
}

async function versionOf(content: EditInput, overrides: Partial<CreateOwnInput> = {}) {
  const { versionId } = await saved(content, overrides);
  const [version] = await database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.id, versionId));
  return version;
}

const ruleOf = async (content: EditInput) => (await versionOf(content)).answerRules;

describe.each([
  ["short_answer", SHORT],
  ["essay", ESSAY],
] as const)("the rule of an own %s", (_type, content) => {
  it("is the app default when left out and the teacher has none", async () => {
    const plain = { ...content, answerDisplayMd: "Tujuh sepertiga." };
    expect(await ruleOf(plain)).toEqual(DEFAULT_ANSWER_RULES);
  });

  it("is the teacher's default when left out", async () => {
    await setDefault(NEAR);
    expect(await ruleOf(content)).toEqual(NEAR);
  });

  it("is none when null is sent", async () => {
    await setDefault(NEAR);
    expect(await ruleOf({ ...content, answerRules: null })).toBeNull();
  });

  it("is the one sent, not fitted", async () => {
    await setDefault(round(0));
    // Fitted, a typed whole number would be exact.
    const sent = { ...content, answerDisplayMd: "7", answerRules: round(0) };
    expect(await ruleOf(sent)).toEqual(round(0));
  });

  it("never comes from another teacher's default", async () => {
    await setDefault(NEAR, USER_B);
    expect(await ruleOf(content)).toMatchObject({ exactness: { kind: "exact" } });
  });
});

describe("a default rounding fitted to what was typed", () => {
  it.each([
    ["7,3", round(1), round(1)],
    ["7,33", round(2), round(2)],
    ["7,33", round(1), { ...round(1), exactness: { kind: "exact" } }],
    ["7", round(1), { ...round(1), exactness: { kind: "exact" } }],
    ["7", round(0), { ...round(0), exactness: { kind: "exact" } }],
    ["22/3", round(1), { ...round(1), exactness: { kind: "exact" } }],
  ])("%s under %o", async (typed, preset, expected) => {
    await setDefault(preset);
    expect(await ruleOf({ ...SHORT, answerDisplayMd: typed })).toEqual(expected);
  });

  it.each([
    [0, "7", "Berapakah $22 : 3$? Bulatkan ke satuan terdekat."],
    [1, "7,3", "Berapakah $22 : 3$? Bulatkan sampai 1 desimal."],
  ] as const)(
    "follows the %i decimals the stem states",
    async (places, typed, stemMd) => {
      expect(await ruleOf({ ...SHORT, stemMd, answerDisplayMd: typed })).toEqual(
        round(places),
      );
    },
  );

  it.each([
    [0, "7"],
    [1, "7,3"],
  ] as const)("stores %i decimals sent with %s", async (places, typed) => {
    const version = await versionOf({
      ...SHORT,
      answerDisplayMd: typed,
      answerRules: round(places),
    });
    expect(version.answerRules).toEqual(round(places));
    expect(version.verificationStatus).toBe("belum_dapat_diverifikasi");
  });
});

describe("a key that does not follow the rounding its question asks for", () => {
  it("is a finding, saved only with a note", async () => {
    const content = {
      ...SHORT,
      stemMd: "Berapakah $22 : 3$? Bulatkan sampai satu desimal.",
      answerDisplayMd: "7,33",
    };
    expect(await create(content)).toMatchObject({
      ok: false,
      error: { code: "findings" },
    });
    expect(await versionOf(content, { note: "Sengaja begitu." })).toMatchObject({
      answerRules: round(1),
    });
  });
});

describe("a key that contradicts the rule sent", () => {
  const WRONG = { ...SHORT, answerDisplayMd: "7,4", answerRules: round(0) };

  it("is a finding, saved only with a note", async () => {
    expect(await create(WRONG)).toMatchObject({
      ok: false,
      error: { code: "findings" },
    });
    expect(await versionOf(WRONG, { note: "Sengaja begitu." })).toMatchObject({
      answerRules: round(0),
      verificationStatus: "ketidaksesuaian",
    });
  });
});

describe("a repeated save", () => {
  const count = async () => (await database.db.select().from(questions)).length;
  const twice = async (first: EditInput, second: EditInput) => {
    const questionId = crypto.randomUUID();
    const one = await saved(first, { questionId });
    await setDefault(NEAR);
    const two = await saved(second, { questionId });
    return { one, two, questionId };
  };

  it.each([
    ["left out", SHORT],
    ["null", { ...SHORT, answerRules: null }],
    ["a rule", { ...SHORT, answerRules: round(2) }],
  ])(
    "finds its question with %s, whatever the default now is",
    async (_name, content) => {
      const { one, two } = await twice(content, content);
      expect(two).toEqual({ ...one, repeated: true });
      expect(await count()).toBe(1);
    },
  );

  it.each([
    ["another rule", round(1)],
    ["no rule", null],
  ])("is another question when it sends %s", async (_name, answerRules) => {
    const first = { ...SHORT, answerRules: round(2) };
    const other = { ...SHORT, answerRules };
    const { one, two, questionId } = await twice(first, other);
    expect(two.questionId).not.toBe(one.questionId);
    expect(await saved(other, { questionId })).toEqual({ ...two, repeated: true });
    expect(await count()).toBe(2);
  });

  it("matches whatever was stored when it leaves the rule out", async () => {
    const { one, two } = await twice({ ...SHORT, answerRules: round(2) }, SHORT);
    expect(two).toEqual({ ...one, repeated: true });
  });
});

describe("an own uraian's unit", () => {
  it("is saved", async () => {
    const version = await versionOf({
      ...ESSAY,
      answerDisplayMd: "12 ekor",
      unit: "ekor",
    });
    expect(version.parts).toMatchObject({ unit: "ekor" });
    expect(version.answer).toMatchObject({ machine: "12" });
  });

  it("is none when sent empty", async () => {
    expect((await versionOf({ ...ESSAY, unit: "" })).parts).toMatchObject({
      unit: null,
    });
  });
});

describe("a type without a rule", () => {
  it("stores none, whatever the default", async () => {
    await setDefault(NEAR);
    const rule = await ruleOf({
      stemMd: "Hitung $1 + 1$.",
      options: (["A", "B", "C", "D"] as const).map((label, i) => ({
        label,
        textMd: String(i + 1),
      })),
      correctLabel: "B",
      answerDisplayMd: "2",
      explanationMd: "",
      steps: [],
    });
    expect(rule).toBeNull();
  });
});
