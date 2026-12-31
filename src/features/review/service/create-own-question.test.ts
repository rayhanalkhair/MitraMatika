import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  cpElements,
  curriculumVersions,
  learningObjectives,
  questions,
  questionSources,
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
import { bankQuerySchema, getBankList, getBankQuestion } from "@/features/bank";
import type { EditInput, McEditInput } from "../schema/edit-input";
import {
  createOwnQuestion,
  OWN_QUESTION_DAILY_LIMIT,
  type CreateOwnInput,
} from "./create-own-question";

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
  curriculum = await seedCurriculum(database.db);
});

const options = (texts: string[]) =>
  texts.map((textMd, i) => ({ label: (["A", "B", "C", "D"] as const)[i], textMd }));

const MC: McEditInput = {
  stemMd: "Hitung $1 + 1$.",
  options: options(["1", "2", "3", "4"]),
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "",
  steps: [],
};

const EACH: [string, EditInput, string][] = [
  ["multiple_choice", { ...MC, level: "mots" }, "2"],
  [
    "short_answer",
    {
      type: "short_answer",
      stemMd: "Berapa setengah dari 25?",
      answerDisplayMd: "12,5",
      unit: "cm",
      accepted: ["25/2"],
      explanationMd: "",
      steps: [],
    },
    "12,5",
  ],
  [
    "complex_choice",
    {
      type: "complex_choice",
      variant: "true_false",
      stemMd: "Tentukan benar atau salah.",
      statements: [
        { textMd: "2 adalah prima", correct: true },
        { textMd: "4 adalah prima", correct: false },
        { textMd: "5 adalah prima", correct: true },
      ],
      explanationMd: "",
      steps: [],
    },
    "Benar",
  ],
  [
    "essay",
    {
      type: "essay",
      stemMd: "Jelaskan arti gradien.",
      answerDisplayMd: "Kemiringan garis.",
      keyPoints: ["Menyebut kemiringan", "Memberi contoh"],
      explanationMd: "",
      steps: [],
    },
    "Kemiringan",
  ],
  [
    "matching",
    {
      type: "matching",
      stemMd: "Jodohkan.",
      premises: [
        { textMd: "$1 + 1$", response: "A" },
        { textMd: "$2 + 2$", response: "B" },
        { textMd: "$3 + 3$", response: "C" },
      ],
      responses: [{ textMd: "2" }, { textMd: "4" }, { textMd: "6" }, { textMd: "8" }],
      explanationMd: "",
      steps: [],
    },
    "A",
  ],
  [
    "two_tier",
    {
      type: "two_tier",
      stemMd: "Berapakah $2 + 3$?",
      options: options(["4", "5", "6", "7"]),
      correctLabel: "B",
      reasonOptions: options(["Selisihnya 1", "Jumlahnya 5", "Hasil kali 6", "Ganjil"]),
      reasonLabel: "B",
      answerDisplayMd: "5",
      explanationMd: "",
      steps: [],
    },
    "5",
  ],
];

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

const saved = async (content: EditInput, overrides: Partial<CreateOwnInput> = {}) => {
  const result = await create(content, overrides);
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.data;
};

const count = async () => (await database.db.select().from(questions)).length;

describe("createOwnQuestion", () => {
  it.each(EACH)(
    "stores a %s straight into the bank and reads it back",
    async (type, content, answer) => {
      const { questionId, versionId } = await saved(content);

      const list = await getBankList(db(), {
        ownerId: USER_A,
        query: bankQuerySchema.parse({ origin: "manual" }),
      });
      expect(list.items.map((item) => [item.questionId, item.type])).toEqual([
        [questionId, type],
      ]);
      const read = await getBankQuestion(db(), { ownerId: USER_A, questionId });
      expect(read?.question).toMatchObject({
        type,
        stemMd: content.stemMd,
        explanationMd: "",
        versionNo: 1,
        banked: true,
        own: true,
      });
      expect(read?.question.answerDisplayMd).toContain(answer);
      expect(read?.curriculum?.topicTitle).toBeTruthy();

      const [question] = await database.db.select().from(questions);
      const [version] = await database.db.select().from(questionVersions);
      const [source] = await database.db.select().from(questionSources);
      const [run] = await database.db.select().from(verificationRuns);
      expect([question, version, source, run].map((row) => row.ownerId)).toEqual([
        USER_A,
        USER_A,
        USER_A,
        USER_A,
      ]);
      expect(question).toMatchObject({
        status: "approved",
        origin: "manual",
        grade: 8,
        topicId: curriculum.topicId,
        generationRequestId: null,
        approvedVersionId: versionId,
        currentVersionId: versionId,
        approvalOverride: null,
        bankedAt: NOW,
      });
      expect(question.searchText).toContain(content.stemMd.toLowerCase().slice(0, 4));
      expect(version).toMatchObject({
        id: versionId,
        versionNo: 1,
        author: "teacher",
        changeKind: "edited",
        generationRunId: null,
        verificationStatus: "belum_dapat_diverifikasi",
      });
      expect(source).toMatchObject({
        kind: "curriculum",
        anchorLabel: curriculum.sourceRef,
      });
      expect(run.status).toBe("belum_dapat_diverifikasi");
    },
  );

  it("is not listed for another teacher", async () => {
    const { questionId } = await saved({ ...MC, level: null });
    expect(await getBankQuestion(db(), { ownerId: USER_B, questionId })).toBeNull();
  });

  it("refuses a topic of another grade", async () => {
    const result = await create({ ...MC, level: null }, { grade: 9 });
    expect(result).toEqual({ ok: false, error: { code: "topic" } });
    expect(await count()).toBe(0);
  });

  it("refuses a topic of a curriculum that is not active", async () => {
    const old = curriculum.topicId;
    curriculum = await seedCurriculum(database.db, "v2");
    const result = await create({ ...MC, level: null }, { topicId: old });
    expect(result).toEqual({ ok: false, error: { code: "topic" } });
    expect(await count()).toBe(0);
  });

  it("refuses math that does not parse, naming the field", async () => {
    const result = await create({ ...MC, level: null, stemMd: "Hitung $\\frac{1$." });
    expect(result).toEqual({
      ok: false,
      error: { code: "invalid", fields: ["stemMd"] },
    });
  });

  const WRONG: McEditInput = {
    ...MC,
    level: null,
    options: options(["2", "2", "3", "4"]),
  };

  it("takes the marked option as the final answer", async () => {
    await saved({ ...MC, level: null, correctLabel: "C" });
    const [version] = await database.db.select().from(questionVersions);
    expect(version.answer).toMatchObject({ correctLabel: "C", display_md: "3" });
    expect(version.verificationStatus).toBe("belum_dapat_diverifikasi");
  });

  it("returns findings for a structural fault", async () => {
    const result = await create(WRONG);
    expect(JSON.stringify(result)).toContain("Pilihan bernilai sama");
    expect(await count()).toBe(0);
  });

  it("refuses a note that is too short", async () => {
    const result = await create(WRONG, { note: "  pendek  " });
    expect(result).toEqual({ ok: false, error: { code: "invalidNote" } });
    expect(await count()).toBe(0);
  });

  it("saves with a note, as contradicted and overridden for that version", async () => {
    const { versionId, status } = await saved(WRONG, {
      note: "Sengaja: soal jebakan.",
    });
    expect(status).toBe("ketidaksesuaian");
    const [question] = await database.db.select().from(questions);
    expect(question.status).toBe("approved");
    expect(question.approvalOverride).toEqual({
      note: "Sengaja: soal jebakan.",
      versionId,
      at: NOW.toISOString(),
    });
  });

  it("keeps no note on a question with no findings", async () => {
    await saved({ ...MC, level: null }, { note: "Catatan yang tidak perlu." });
    const [question] = await database.db.select().from(questions);
    expect(question.approvalOverride).toBeNull();
  });

  it("gives one question for the same id twice", async () => {
    const questionId = crypto.randomUUID();
    const first = await saved({ ...MC, level: null }, { questionId });
    const again = await saved({ ...MC, level: null }, { questionId });
    expect(again).toEqual({ ...first, repeated: true });
    expect(await count()).toBe(1);
  });

  it.each(EACH)("knows a repeated %s for the same one", async (_type, content) => {
    const questionId = crypto.randomUUID();
    await saved(content, { questionId });
    expect(await saved(content, { questionId })).toMatchObject({
      questionId,
      repeated: true,
    });
    expect(await count()).toBe(1);
  });

  it("saves what was typed after a lost answer as another question, once", async () => {
    const questionId = crypto.randomUUID();
    const content = { ...MC, level: null };
    await saved(content, { questionId });
    const typedOn = { ...content, stemMd: "Berapa 13 + 13?" };
    const second = await saved(typedOn, { questionId });
    expect(second.questionId).not.toBe(questionId);
    expect(second).not.toHaveProperty("repeated");
    expect(await saved(typedOn, { questionId })).toEqual({ ...second, repeated: true });
    expect(await count()).toBe(2);
    const stems = await database.db
      .select({ stem: questionVersions.stemMd })
      .from(questionVersions);
    expect(stems.map((row) => row.stem).sort()).toEqual(
      [content.stemMd, typedOn.stemMd].sort(),
    );
  });

  it.each([
    ["difficulty", { difficulty: "sulit" as const }],
    ["level", { level: "hots" as const }],
  ])("counts another %s as other content", async (_name, change) => {
    const questionId = crypto.randomUUID();
    await saved({ ...MC, level: null }, { questionId });
    const { level = null, ...over } = change as { level?: "hots" };
    const second = await saved({ ...MC, level }, { questionId, ...over });
    expect(second.questionId).not.toBe(questionId);
  });

  it("does not answer with a question that is in the trash", async () => {
    const questionId = crypto.randomUUID();
    await saved({ ...MC, level: null }, { questionId });
    await database.db.update(questions).set({ deletedAt: NOW });
    const second = await saved({ ...MC, level: null }, { questionId });
    expect(second.questionId).not.toBe(questionId);
    expect(await count()).toBe(2);
  });

  it("gives one question for two saves at once", async () => {
    const questionId = crypto.randomUUID();
    await Promise.all([
      saved({ ...MC, level: null }, { questionId }),
      saved({ ...MC, level: null }, { questionId }),
    ]);
    expect(await count()).toBe(1);
  });

  it("does not answer for an id another teacher holds", async () => {
    const questionId = crypto.randomUUID();
    await saved({ ...MC, level: null }, { questionId });
    const result = await create({ ...MC, level: null }, { questionId, ownerId: USER_B });
    expect(result).toEqual({ ok: false, error: { code: "conflict" } });
  });

  it("stops at the daily cap, counted per teacher and per Jakarta day", async () => {
    const row = {
      origin: "manual",
      grade: 8,
      difficulty: "sedang",
      topicId: curriculum.topicId,
      createdAt: NOW,
    };
    await database.db.insert(questions).values(
      Array.from({ length: OWN_QUESTION_DAILY_LIMIT }, () => ({
        ...row,
        ownerId: USER_A,
      })),
    );
    expect(await create({ ...MC, level: null })).toEqual({
      ok: false,
      error: { code: "dailyLimit", limit: OWN_QUESTION_DAILY_LIMIT },
    });
    expect(await create({ ...MC, level: null }, { ownerId: USER_B })).toMatchObject({
      ok: true,
    });
    const tomorrow = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    expect(await create({ ...MC, level: null }, { now: tomorrow })).toMatchObject({
      ok: true,
    });
  });

  it("hands the saved version on inside the same transaction, once", async () => {
    const questionId = crypto.randomUUID();
    const handed: unknown[] = [];
    const afterSave: CreateOwnInput["afterSave"] = (_tx, target) => {
      handed.push(target);
      return Promise.resolve();
    };
    const first = await saved({ ...MC, level: null }, { questionId, afterSave });
    await saved({ ...MC, level: null }, { questionId, afterSave });
    expect(handed).toEqual([{ ownerId: USER_A, questionId, versionId: first.versionId }]);
  });

  it("writes nothing when any part of the save fails", async () => {
    await expect(
      create(
        { ...MC, level: null },
        { afterSave: () => Promise.reject(new Error("boom")) },
      ),
    ).rejects.toThrow("boom");
    expect(await count()).toBe(0);
    expect(await database.db.select().from(questionVersions)).toEqual([]);
    expect(await database.db.select().from(verificationRuns)).toEqual([]);
    expect(await database.db.select().from(questionSources)).toEqual([]);
  });
});
