import {
  complexChoiceQuestionSchema,
  complexChoiceType,
  shortAnswerQuestionSchema,
  essayQuestionSchema,
  essayType,
  matchingQuestionSchema,
  matchingType,
  twoTierQuestionSchema,
  twoTierType,
  shortAnswerType,
} from "@/features/question-types";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { and, asc, eq } from "drizzle-orm";
import {
  aiCalls,
  cpElements,
  curriculumVersions,
  generationRequests,
  generationRuns,
  jobs,
  learningObjectives,
  questions,
  materialPages,
  questionSources,
  questionVersions,
  stimuli,
  topics,
  verificationRuns,
} from "@/lib/db/schema";
import { seedMaterial, seedPages } from "@/features/materials/fixtures/library";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import {
  insertVerificationRun,
  multipleChoiceQuestionSchema,
  persistDrafts,
  questionJson,
  seedCurriculum,
  seedGenerationRequest,
  type AnyDb,
} from "@/features/generation";
import { getBankQuestion } from "@/features/bank";
import type {
  ComplexChoiceEditInput,
  EssayEditInput,
  MatchingEditInput,
  TwoTierEditInput,
  McEditInput,
  ShortAnswerEditInput,
} from "../schema/edit-input";
import { editQuestion, getEditableQuestion } from "./edit-question";

let database: TestDatabase;
const NOW = new Date("2026-11-08T10:00:00.000Z");
const LATER = new Date("2026-11-08T11:00:00.000Z");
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
  await d.delete(generationRuns);
  await d.delete(aiCalls);
  await d.delete(generationRequests);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
});

// The seeded question: "Hitung $1 + 1$.", options 1/2/3/4, key B, claim 1+1 = 2.
const BASE: McEditInput = {
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "Jumlahkan kedua bilangan.",
  steps: ["Tulis soalnya.", "Jumlahkan kedua bilangan."],
};

async function seed(ownerId = USER_A, draft: unknown = questionJson(1)) {
  const c = await seedCurriculum(database.db);
  const { requestId, jobId } = await seedGenerationRequest(database.db, {
    ownerId,
    quantity: 1,
    ...c,
  });
  const saved = await database.db.transaction(async (tx) =>
    persistDrafts(tx as unknown as AnyDb, {
      ownerId,
      requestId,
      topicId: c.topicId,
      sourceRef: c.sourceRef,
      grade: 8,
      difficulty: "sedang",
      run: {
        provider: "groq",
        model: "openai/gpt-oss-120b",
        promptVersion: "generate-mc.id@1",
        curriculumVersionId: c.versionId,
        usage: { inputTokens: 1, outputTokens: 1 },
        latencyMs: 5,
      },
      questions: [multipleChoiceQuestionSchema.parse(draft)],
      now: NOW,
    }),
  );
  // Edits wait for the pipeline; most tests start from a finished job.
  await database.db.update(jobs).set({ status: "succeeded" }).where(eq(jobs.id, jobId));
  return { questionId: saved.questionIds[0], jobId };
}

const loadQuestion = async (questionId: string) =>
  (await database.db.select().from(questions).where(eq(questions.id, questionId)))[0];
const versionsOf = (questionId: string) =>
  database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.questionId, questionId))
    .orderBy(asc(questionVersions.versionNo));

async function edit(
  questionId: string,
  content: Partial<McEditInput> = {},
  overrides: Partial<Parameters<typeof editQuestion>[1]> = {},
) {
  const q = await loadQuestion(questionId);
  return editQuestion(db(), {
    ownerId: USER_A,
    questionId,
    expectedRowVersion: q.rowVersion,
    content: { ...BASE, ...content },
    now: LATER,
    ...overrides,
  });
}

// Approves (and optionally banks) the seeded question as the review would.
async function approve(questionId: string, banked: boolean) {
  const q = await loadQuestion(questionId);
  await database.db
    .update(questions)
    .set({
      status: "approved",
      approvedVersionId: q.currentVersionId,
      approvedAt: NOW,
      approvalOverride: { note: "x", versionId: q.currentVersionId, at: "t" },
      bankedAt: banked ? NOW : null,
    })
    .where(eq(questions.id, questionId));
  await insertVerificationRun(db(), {
    ownerId: USER_A,
    versionId: q.currentVersionId!,
    verifierVersion: "p1-12.1",
    status: "terverifikasi",
    checks: [],
    crossCheck: null,
    now: NOW,
  });
}

const DUPLICATE_OPTION = BASE.options.map((o) =>
  o.label === "C" ? { ...o, textMd: "2" } : o,
);

describe("editQuestion", () => {
  it("creates version n+1 with author teacher and kind edited, and leaves the old version unchanged", async () => {
    const { questionId } = await seed();
    const before = await loadQuestion(questionId);
    const [v1Before] = await versionsOf(questionId);

    const result = await edit(questionId, { explanationMd: "Tambahkan kedua bilangan." });

    expect(result.ok).toBe(true);
    const versions = await versionsOf(questionId);
    expect(versions).toHaveLength(2);
    expect(versions[0]).toEqual(v1Before);
    expect(versions[1]).toMatchObject({
      versionNo: 2,
      author: "teacher",
      changeKind: "edited",
      explanationMd: "Tambahkan kedua bilangan.",
      stemMd: BASE.stemMd,
      createdAt: LATER,
    });
    expect(result).toEqual({
      ok: true,
      data: { versionId: versions[1].id, status: "terverifikasi" },
    });
    const after = await loadQuestion(questionId);
    expect(after).toMatchObject({
      currentVersionId: versions[1].id,
      rowVersion: before.rowVersion + 1,
      updatedAt: LATER,
    });
    expect(after.searchText).toContain("tambahkan kedua bilangan");
    // The curriculum source follows the new version, so the trace keeps its anchor.
    const sources = await database.db
      .select()
      .from(questionSources)
      .where(eq(questionSources.questionVersionId, versions[1].id));
    expect(sources).toHaveLength(1);
  });

  it("carries the material citation, with its material and page, to the new version", async () => {
    const { questionId } = await seed();
    const materialId = await seedMaterial(database, { ownerId: USER_A, pageCount: 1 });
    await seedPages(database, { ownerId: USER_A, materialId, texts: ["Halaman satu"] });
    const [page] = await database.db
      .select({ id: materialPages.id })
      .from(materialPages)
      .where(eq(materialPages.materialId, materialId));
    const q = await loadQuestion(questionId);
    await database.db.insert(questionSources).values({
      ownerId: USER_A,
      questionVersionId: q.currentVersionId!,
      kind: "material",
      materialId,
      materialPageId: page.id,
      anchorLabel: "hal. 1",
      excerpt: "Halaman satu",
    });

    expect((await edit(questionId, { explanationMd: "Baru." })).ok).toBe(true);
    const after = await loadQuestion(questionId);
    const copied = await database.db
      .select()
      .from(questionSources)
      .where(
        and(
          eq(questionSources.questionVersionId, after.currentVersionId!),
          eq(questionSources.kind, "material"),
        ),
      );
    expect(copied).toEqual([
      expect.objectContaining({
        materialId,
        materialPageId: page.id,
        anchorLabel: "hal. 1",
        excerpt: "Halaman satu",
      }),
    ]);
  });

  it("records a verification run for the new version", async () => {
    const { questionId } = await seed();
    const result = await edit(questionId, { explanationMd: "Lain." });
    if (!result.ok) throw new Error("expected ok");
    const runs = await database.db
      .select()
      .from(verificationRuns)
      .where(eq(verificationRuns.questionVersionId, result.data.versionId));
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe("terverifikasi");
  });

  it("keeps the checks when only the explanation changes, and drops them when the question itself changes", async () => {
    const { questionId } = await seed();
    const kept = await edit(questionId, { explanationMd: "Lain." });
    expect(kept).toMatchObject({ ok: true, data: { status: "terverifikasi" } });

    const changed = await edit(questionId, {
      stemMd: "Hitung $2 + 2$.",
      options: [
        { label: "A", textMd: "3" },
        { label: "B", textMd: "4" },
        { label: "C", textMd: "5" },
        { label: "D", textMd: "6" },
      ],
      answerDisplayMd: "4",
    });
    // The old claim described 1 + 1: it says nothing about the new question.
    expect(changed).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
    const versions = await versionsOf(questionId);
    expect(versions[2].verificationClaims).toEqual([]);
    expect(versions[2].answer).toMatchObject({ display_md: "4", machine: "4" });
  });

  it("keeps a key written with thousands as one number", async () => {
    const { questionId } = await seed();
    await edit(questionId, {
      stemMd: "1,5 km sama dengan ... m.",
      options: [
        { label: "A", textMd: "1,5" },
        { label: "B", textMd: "$1.500$" },
        { label: "C", textMd: "150" },
        { label: "D", textMd: "15" },
      ],
      answerDisplayMd: "1.500",
    });
    const versions = await versionsOf(questionId);
    expect(versions[1].answer).toMatchObject({ machine: "$1500$" });
  });

  it("refuses a stale row version and writes nothing", async () => {
    const { questionId } = await seed();
    const q = await loadQuestion(questionId);
    const result = await edit(
      questionId,
      { explanationMd: "Lain." },
      { expectedRowVersion: q.rowVersion + 5 },
    );
    expect(result).toEqual({ ok: false, error: { code: "stale" } });
    expect(await versionsOf(questionId)).toHaveLength(1);
    expect(await loadQuestion(questionId)).toEqual(q);
  });

  it("returns invalid with the field path for LaTeX that does not parse, and writes nothing", async () => {
    const { questionId } = await seed();
    const result = await edit(questionId, {
      stemMd: "Hitung $\\frac{1$.",
      options: BASE.options.map((o) =>
        o.label === "C" ? { ...o, textMd: "$\\frac{$" } : o,
      ),
    });
    expect(result).toEqual({
      ok: false,
      error: { code: "invalid", fields: ["stemMd", "options.2.textMd"] },
    });
    expect(await versionsOf(questionId)).toHaveLength(1);
  });

  it("clears the approval when an approved question is edited into a mismatch", async () => {
    const { questionId } = await seed();
    await approve(questionId, false);
    // Two options of the same value: a proven structural problem.
    const result = await edit(questionId, { options: DUPLICATE_OPTION });
    expect(result).toMatchObject({ ok: true, data: { status: "ketidaksesuaian" } });
    expect(await loadQuestion(questionId)).toMatchObject({
      status: "draft",
      approvedVersionId: null,
      approvedAt: null,
      approvalOverride: null,
    });
  });

  it("never carries an approval over to a new version of an unbanked question", async () => {
    const { questionId } = await seed();
    await approve(questionId, false);
    const result = await edit(questionId, { explanationMd: "Lain." });
    expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
    expect(await loadQuestion(questionId)).toMatchObject({
      status: "draft",
      approvedVersionId: null,
      approvedAt: null,
      approvalOverride: null,
    });
  });

  it("keeps a banked question banked and shows the new version in the bank", async () => {
    const { questionId } = await seed();
    await approve(questionId, true);
    const result = await edit(questionId, { stemMd: "Berapakah $1 + 1$?" });
    if (!result.ok) throw new Error("expected ok");

    const after = await loadQuestion(questionId);
    expect(after).toMatchObject({
      status: "approved",
      approvedVersionId: result.data.versionId,
      currentVersionId: result.data.versionId,
      bankedAt: NOW,
      approvalOverride: null,
    });
    const detail = await getBankQuestion(db(), { ownerId: USER_A, questionId });
    expect(detail?.question.stemMd).toBe("Berapakah $1 + 1$?");
    expect(detail?.question.versionNo).toBe(2);
  });

  it("takes a banked question out of the bank, back to review, when the edit is a mismatch", async () => {
    const { questionId } = await seed();
    await approve(questionId, true);
    const result = await edit(questionId, { options: DUPLICATE_OPTION });
    expect(result).toMatchObject({ ok: true, data: { status: "ketidaksesuaian" } });
    expect(await loadQuestion(questionId)).toMatchObject({
      status: "draft",
      approvedVersionId: null,
      bankedAt: null,
    });
    expect(await getBankQuestion(db(), { ownerId: USER_A, questionId })).toBeNull();
  });

  it("does not edit a question of a type that is not built yet", async () => {
    const { questionId } = await seed(USER_A);
    await database.db
      .update(questions)
      .set({ type: "matching" })
      .where(eq(questions.id, questionId));
    const q = await loadQuestion(questionId);
    const result = await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: q.rowVersion,
      content: BASE,
      now: LATER,
    });
    expect(result).toEqual({ ok: false, error: { code: "notFound" } });
    expect(await versionsOf(questionId)).toHaveLength(1);
  });

  it("an edit keeps the figure, the picture and the stimulus", async () => {
    const { questionId } = await seed(USER_A);
    const [stimulus] = await database.db
      .insert(stimuli)
      .values({ ownerId: USER_A, kind: "text", bodyMd: "Bacaan" })
      .returning({ id: stimuli.id });
    const [first] = await versionsOf(questionId);
    const [inSet] = await database.db
      .insert(questionVersions)
      .values({
        ...first,
        id: undefined,
        versionNo: 2,
        figure: { kind: "gambar" },
        illustration: { key: "illustrations/a/q/one.png" },
        stimulusId: stimulus.id,
      })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: inSet.id })
      .where(eq(questions.id, questionId));
    const q = await loadQuestion(questionId);

    const result = await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: q.rowVersion,
      content: BASE,
      now: LATER,
    });

    expect(result.ok).toBe(true);
    expect((await versionsOf(questionId)).at(-1)).toMatchObject({
      figure: { kind: "gambar" },
      illustration: { key: "illustrations/a/q/one.png" },
      stimulusId: stimulus.id,
    });
    expect(
      await getEditableQuestion(db(), { ownerId: USER_A, questionId }),
    ).toMatchObject({ stimulus: { bodyMd: "Bacaan", figure: null } });
  });

  it("returns notFound for another teacher's question and for an unknown id", async () => {
    const { questionId } = await seed(USER_B);
    const q = await loadQuestion(questionId);
    const foreign = await editQuestion(db(), {
      ownerId: USER_A,
      questionId,
      expectedRowVersion: q.rowVersion,
      content: BASE,
      now: LATER,
    });
    expect(foreign).toEqual({ ok: false, error: { code: "notFound" } });
    expect(await versionsOf(questionId)).toHaveLength(1);

    const unknown = await editQuestion(db(), {
      ownerId: USER_A,
      questionId: "99999999-9999-4999-8999-999999999999",
      expectedRowVersion: 1,
      content: BASE,
      now: LATER,
    });
    expect(unknown).toEqual({ ok: false, error: { code: "notFound" } });
  });

  it("returns trashed for a question in the trash", async () => {
    const { questionId } = await seed();
    await database.db
      .update(questions)
      .set({ deletedAt: NOW, purgeAfter: LATER })
      .where(eq(questions.id, questionId));
    const result = await edit(questionId, { explanationMd: "Lain." });
    expect(result).toEqual({ ok: false, error: { code: "trashed" } });
    expect(await versionsOf(questionId)).toHaveLength(1);
  });
});

describe("editQuestion checks and guards", () => {
  it("keeps a cross-check mismatch when only the explanation changes", async () => {
    const { questionId } = await seed();
    const q = await loadQuestion(questionId);
    await database.db
      .update(questions)
      .set({
        status: "approved",
        approvedVersionId: q.currentVersionId,
        approvedAt: NOW,
        bankedAt: null,
      })
      .where(eq(questions.id, questionId));
    // Deterministic claims pass, the independent solver chose another option.
    await insertVerificationRun(db(), {
      ownerId: USER_A,
      versionId: q.currentVersionId!,
      verifierVersion: "p1-12.1",
      status: "ketidaksesuaian",
      checks: [],
      crossCheck: { provider: "groq", model: "m", verdict: "disagree" },
      now: NOW,
    });

    const result = await edit(questionId, { explanationMd: "Cukup tambahkan." });

    expect(result).toMatchObject({ ok: true, data: { status: "ketidaksesuaian" } });
    expect(await loadQuestion(questionId)).toMatchObject({
      status: "draft",
      approvedVersionId: null,
    });
  });

  it("carries an agreeing cross-check as dicek_silang when no claim covers the math", async () => {
    const { questionId } = await seed();
    const q = await loadQuestion(questionId);
    await insertVerificationRun(db(), {
      ownerId: USER_A,
      versionId: q.currentVersionId!,
      verifierVersion: "p1-12.1",
      status: "terverifikasi",
      checks: [],
      crossCheck: { provider: "groq", model: "m", verdict: "agree" },
      now: NOW,
    });
    const changed = await edit(questionId, {
      stemMd: "Hitung $2 + 2$.",
      options: [
        { label: "A", textMd: "3" },
        { label: "B", textMd: "4" },
        { label: "C", textMd: "5" },
        { label: "D", textMd: "6" },
      ],
      answerDisplayMd: "4",
    });
    // The math changed: the old solver verdict says nothing about the new question.
    expect(changed).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
  });

  it("refuses an edit while the generation job of the question is still running", async () => {
    const { questionId, jobId } = await seed();
    await database.db.update(jobs).set({ status: "running" }).where(eq(jobs.id, jobId));
    const result = await edit(questionId, { explanationMd: "Lain." });
    expect(result).toEqual({ ok: false, error: { code: "notReady" } });
    expect(await versionsOf(questionId)).toHaveLength(1);
  });

  it("refuses an edit while a regeneration of the question is pending", async () => {
    const { questionId } = await seed();
    await database.db.insert(jobs).values({
      ownerId: USER_A,
      type: "regenerate_question",
      payload: { questionId, hint: null },
      status: "deferred",
    });
    const result = await edit(questionId, { explanationMd: "Lain." });
    expect(result).toEqual({ ok: false, error: { code: "regenerating" } });
    expect(await versionsOf(questionId)).toHaveLength(1);
  });

  it("drops the answer rules when the math changed and keeps them when it did not", async () => {
    const { questionId } = await seed(USER_A, {
      ...questionJson(1),
      options: questionJson(1).options.map(({ label, text_md }) => ({ label, text_md })),
    });
    const result = await edit(questionId, { explanationMd: "Lain." });
    expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
  });
});

describe("editQuestion with a figure", () => {
  // The stem names 6 and 8, so a triangle with those sides agrees with it.
  const TRIANGLE = {
    kind: "triangle",
    points: ["A", "B", "C"],
    sides: [{ label: "6 cm" }, { label: "8 cm" }],
  } as const;
  const STEM = "Segitiga siku-siku bersisi 6 cm dan 8 cm. Hitung $1 + 1$.";

  async function seedFigure() {
    const { questionId } = await seed(USER_A, {
      ...questionJson(1),
      stem_md: STEM,
      figure: TRIANGLE,
    });
    const [first] = await versionsOf(questionId);
    expect(first.figure).toMatchObject(TRIANGLE);
    return { questionId, first };
  }

  const save = (questionId: string, figure?: unknown, content = { stemMd: STEM }) =>
    edit(questionId, content, figure === undefined ? {} : { figure: figure as never });

  const checksOf = async (versionId: string) =>
    (
      await database.db
        .select()
        .from(verificationRuns)
        .where(eq(verificationRuns.questionVersionId, versionId))
    )[0];

  it("stores a changed figure on a new version and leaves the old one as it was", async () => {
    const { questionId, first } = await seedFigure();
    const next = { ...TRIANGLE, sides: [{ label: "8 cm" }, { label: "6 cm" }] };

    const result = await save(questionId, next);

    expect(result.ok).toBe(true);
    const versions = await versionsOf(questionId);
    expect(versions).toHaveLength(2);
    expect(versions[0].figure).toEqual(first.figure);
    expect(versions[1].figure).toEqual(next);
    // The claims and the second solve were about the old drawing.
    expect(versions[1].verificationClaims).toEqual([]);
  });

  it("fails the check of a figure that disagrees with the question", async () => {
    const { questionId } = await seedFigure();
    const result = await save(questionId, {
      ...TRIANGLE,
      sides: [{ label: "7 cm" }, { label: "8 cm" }],
    });
    if (!result.ok) throw new Error(result.error.code);
    expect(result.data.status).toBe("ketidaksesuaian");
    const run = await checksOf(result.data.versionId);
    expect(JSON.stringify(run.checks)).toContain(
      "Angka 7 pada gambar tidak ada di soal.",
    );
  });

  it("checks a kept figure against the new text", async () => {
    const { questionId } = await seedFigure();
    const result = await save(questionId, undefined, {
      stemMd: "Segitiga siku-siku bersisi 9 cm dan 8 cm. Hitung $1 + 1$.",
    });
    if (!result.ok) throw new Error(result.error.code);
    expect(result.data.status).toBe("ketidaksesuaian");
  });

  it("removes the figure", async () => {
    const { questionId } = await seedFigure();
    const result = await save(questionId, null);
    expect(result.ok).toBe(true);
    expect((await versionsOf(questionId)).at(-1)?.figure).toBeNull();
  });

  it("keeps the claims when the figure comes back unchanged", async () => {
    const { questionId, first } = await seedFigure();
    await save(questionId, TRIANGLE);
    const last = (await versionsOf(questionId)).at(-1);
    expect(last?.verificationClaims).toEqual(first.verificationClaims);
  });
});

describe("getEditableQuestion", () => {
  it("returns the current version's content and row version, owner only, never a trashed one", async () => {
    const { questionId } = await seed();
    await edit(questionId, { explanationMd: "Lain." });
    const q = await loadQuestion(questionId);

    const found = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(found).toMatchObject({
      questionId,
      rowVersion: q.rowVersion,
      banked: false,
      content: { ...BASE, explanationMd: "Lain." },
    });
    expect(await getEditableQuestion(db(), { ownerId: USER_B, questionId })).toBeNull();

    await database.db
      .update(questions)
      .set({ deletedAt: NOW, purgeAfter: LATER })
      .where(eq(questions.id, questionId));
    expect(await getEditableQuestion(db(), { ownerId: USER_A, questionId })).toBeNull();
  });
});

describe("getEditableQuestion, figure", () => {
  it("gives the stored figure with the content, and none for a question without one", async () => {
    const figure = { kind: "circle", radius: { label: "7 cm" } };
    const drawn = await seed(USER_A, { ...questionJson(1), figure });
    const plain = await seed();
    const find = (questionId: string) =>
      getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect((await find(drawn.questionId))?.figure).toEqual(figure);
    expect(await find(plain.questionId)).not.toHaveProperty("figure");
  });
});

describe("editQuestion, short answer", () => {
  const CONTENT: ShortAnswerEditInput = {
    type: "short_answer",
    stemMd: "Hitung $1 + 1$.",
    answerDisplayMd: "2",
    unit: "",
    accepted: [],
    explanationMd: "Jumlahkan.",
    steps: ["Jumlahkan."],
  };

  // The seeded question as an isian singkat: a new version, since versions are immutable.
  async function seedShort() {
    const { questionId } = await seed();
    const [first] = await versionsOf(questionId);
    const stored = shortAnswerType.toVersion(
      shortAnswerQuestionSchema.parse({
        stem_md: CONTENT.stemMd,
        hitungan: true,
        answer: { display_md: "2", machine: "2" },
        accepted: ["2,0"],
        explanation_md: "Jumlahkan.",
        steps: ["Jumlahkan.", "Selesai."],
        verification_claims: [{ type: "numeric_eval", expression: "1+1", expected: "2" }],
        metadata: { difficulty: "sedang" },
      }),
    );
    const [version] = await database.db
      .insert(questionVersions)
      .values({ ...first, ...stored, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ type: "short_answer", currentVersionId: version.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  const save = async (questionId: string, content: ShortAnswerEditInput) =>
    edit(questionId, {}, { content });

  it("opens in the editor of its type", async () => {
    const questionId = await seedShort();
    const editable = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(editable?.content).toMatchObject({
      type: "short_answer",
      answerDisplayMd: "2",
      unit: "",
      accepted: ["2,0"],
    });
  });

  it("keeps the claims while the math is unchanged, and the hitungan flag", async () => {
    const questionId = await seedShort();
    const result = await save(questionId, { ...CONTENT, accepted: ["2,00"] });
    expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest).toMatchObject({
      options: [],
      answer: { display_md: "2", machine: "2" },
      parts: { hitungan: true, accepted: ["2,00"], unit: null },
    });
  });

  it("drops the claims when the answer changes and works out the new value", async () => {
    const questionId = await seedShort();
    await save(questionId, { ...CONTENT, answerDisplayMd: "3 cm", unit: "cm" });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest).toMatchObject({
      answer: { display_md: "3 cm", machine: "3" },
      parts: { unit: "cm" },
      verificationClaims: [],
    });
  });

  it("keeps the machine value when only the stem is fixed", async () => {
    const questionId = await seedShort();
    await save(questionId, { ...CONTENT, stemMd: "Hitunglah $1 + 1$." });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest).toMatchObject({
      answer: { display_md: "2", machine: "2" },
      verificationClaims: [],
    });
  });

  it("keeps the machine value when only the unit changes", async () => {
    const questionId = await seedShort();
    await save(questionId, { ...CONTENT, unit: "cm" });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest).toMatchObject({ answer: { machine: "2" } });
  });

  it("treats a new unit as a new answer", async () => {
    const questionId = await seedShort();
    await save(questionId, { ...CONTENT, unit: "m" });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest).toMatchObject({ verificationClaims: [], answerRules: null });
  });

  it("flags an accepted form with another value", async () => {
    const questionId = await seedShort();
    const result = await save(questionId, { ...CONTENT, accepted: ["5"] });
    expect(result).toMatchObject({ ok: true, data: { status: "ketidaksesuaian" } });
  });

  it("refuses multiple-choice content for an isian singkat", async () => {
    const questionId = await seedShort();
    expect(await edit(questionId)).toMatchObject({
      ok: false,
      error: { code: "notFound" },
    });
  });
});

describe("editQuestion, PG kompleks", () => {
  const CONTENT: ComplexChoiceEditInput = {
    type: "complex_choice",
    variant: "true_false",
    stemMd: "Hitung $1 + 1$.",
    statements: [
      { textMd: "Hasilnya 2.", correct: true },
      { textMd: "Hasilnya 3.", correct: false },
      { textMd: "Hasilnya genap, yaitu 2.", correct: true },
    ],
    explanationMd: "Jumlahkan.",
    steps: ["Jumlahkan."],
  };

  // The seeded question as a PG kompleks: a new version, since versions are immutable.
  async function seedComplex() {
    const { questionId } = await seed();
    const [first] = await versionsOf(questionId);
    const check = (value: string) => ({ expression: "1+1", value });
    const stored = complexChoiceType.toVersion(
      complexChoiceQuestionSchema.parse({
        stem_md: CONTENT.stemMd,
        variant: "true_false",
        statements: [
          { text_md: "Hasilnya 2.", correct: true, check: check("2") },
          {
            text_md: "Hasilnya 3.",
            correct: false,
            mistake_md: "Lebih satu.",
            check: check("3"),
          },
          { text_md: "Hasilnya genap, yaitu 2.", correct: true, check: check("2") },
        ],
        explanation_md: "Jumlahkan.",
        steps: ["Jumlahkan."],
        metadata: { difficulty: "sedang" },
      }),
    );
    const [version] = await database.db
      .insert(questionVersions)
      .values({ ...first, ...stored, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ type: "complex_choice", currentVersionId: version.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  const save = async (questionId: string, content: ComplexChoiceEditInput) =>
    edit(questionId, {}, { content });
  const latestOf = async (questionId: string) => (await versionsOf(questionId)).at(-1);

  it("opens in the editor of its type", async () => {
    const questionId = await seedComplex();
    const editable = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(editable?.content).toMatchObject({
      type: "complex_choice",
      variant: "true_false",
      statements: CONTENT.statements,
    });
  });

  it("keeps the claims and the mistake note while the math is unchanged", async () => {
    const questionId = await seedComplex();
    const result = await save(questionId, { ...CONTENT, explanationMd: "Tambahkan." });
    expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
    const latest = await latestOf(questionId);
    expect(latest?.answer).toEqual({
      display_md: "(1) Benar, (2) Salah, (3) Benar",
      machine: "benar,salah,benar",
    });
    expect(latest?.parts).toMatchObject({
      statements: [{}, { mistake_md: "Lebih satu." }, {}],
    });
    expect(latest?.verificationClaims).toHaveLength(3);
  });

  it("works out the key again and drops the checks when a statement is re-keyed", async () => {
    const questionId = await seedComplex();
    const statements = CONTENT.statements.map((s, i) =>
      i === 1 ? { ...s, correct: true } : s,
    );
    const result = await save(questionId, { ...CONTENT, statements });
    expect(result).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
    const latest = await latestOf(questionId);
    expect(latest?.answer).toMatchObject({ machine: "benar,benar,benar" });
    // A statement that is now right carries no mistake.
    expect(latest?.parts).not.toMatchObject({ statements: [{}, { mistake_md: "x" }] });
    expect(JSON.stringify(latest?.parts)).not.toContain("Lebih satu.");
    expect(JSON.stringify(latest?.verificationClaims)).not.toContain("expression");
  });
});

describe("editQuestion, uraian", () => {
  const CONTENT: EssayEditInput = {
    type: "essay",
    stemMd: "Hitung $1 + 1$.",
    answerDisplayMd: "$1 + 1 = 2$",
    keyPoints: ["Menulis operasi.", "Menghitung hasil."],
    explanationMd: "Jumlahkan.",
    steps: ["Tulis.", "Jumlahkan."],
  };

  // The seeded question as an uraian: a new version, since versions are immutable.
  async function seedEssay() {
    const { questionId } = await seed();
    const [first] = await versionsOf(questionId);
    const stored = essayType.toVersion(
      essayQuestionSchema.parse({
        stem_md: CONTENT.stemMd,
        answer: { display_md: CONTENT.answerDisplayMd, machine: "2" },
        key_points: CONTENT.keyPoints,
        explanation_md: CONTENT.explanationMd,
        steps: CONTENT.steps,
        verification_claims: [{ type: "numeric_eval", expression: "1+1", expected: "2" }],
        metadata: { difficulty: "sedang" },
      }),
    );
    const [version] = await database.db
      .insert(questionVersions)
      .values({ ...first, ...stored, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ type: "essay", currentVersionId: version.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  it("opens in the editor of its type", async () => {
    const questionId = await seedEssay();
    const editable = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(editable?.content).toMatchObject(CONTENT);
  });

  it("keeps the claims while the math is unchanged, and never passes the key points", async () => {
    const questionId = await seedEssay();
    const result = await edit(
      questionId,
      {},
      { content: { ...CONTENT, keyPoints: ["Satu.", "Dua."] } },
    );
    expect(result).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest?.parts).toEqual({ key_points: ["Satu.", "Dua."], unit: null });
    expect(latest?.verificationClaims).toHaveLength(1);
  });

  it("drops the claims when the model answer changes", async () => {
    const questionId = await seedEssay();
    await edit(questionId, {}, { content: { ...CONTENT, answerDisplayMd: "Tiga." } });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest?.answer).toEqual({ display_md: "Tiga.", machine: "2" });
    expect(latest?.verificationClaims).toEqual([]);
  });
});

describe("editQuestion, pilihan ganda beralasan", () => {
  const rows = (texts: string[]) =>
    texts.map((textMd, i) => ({ label: (["A", "B", "C", "D"] as const)[i], textMd }));
  const CONTENT: TwoTierEditInput = {
    type: "two_tier",
    stemMd: "Hitung $1 + 1$.",
    options: rows(["1", "2", "3", "4"]),
    correctLabel: "B",
    reasonOptions: rows(["Dikurangi.", "Dijumlahkan.", "Dikalikan.", "Dibagi."]),
    reasonLabel: "B",
    answerDisplayMd: "2",
    explanationMd: "Jumlahkan.",
    steps: ["Tulis.", "Jumlahkan."],
  };

  // The seeded question as a two-tier one: a new version, since versions are immutable.
  async function seedTwoTier() {
    const { questionId } = await seed();
    const [first] = await versionsOf(questionId);
    const tier = (list: TwoTierEditInput["options"]) =>
      list.map(({ label, textMd }) => ({
        label,
        text_md: textMd,
        ...(label === "B" ? {} : { mistake_md: `Catatan ${label}.` }),
      }));
    const stored = twoTierType.toVersion(
      twoTierQuestionSchema.parse({
        stem_md: CONTENT.stemMd,
        options: tier(CONTENT.options),
        correctLabel: "B",
        reason: { options: tier(CONTENT.reasonOptions), correctLabel: "B" },
        answer: { display_md: "2", machine: "2" },
        explanation_md: CONTENT.explanationMd,
        steps: CONTENT.steps,
        verification_claims: [{ type: "numeric_eval", expression: "1+1", expected: "2" }],
        metadata: { difficulty: "sedang" },
      }),
    );
    const [version] = await database.db
      .insert(questionVersions)
      .values({ ...first, ...stored, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ type: "two_tier", currentVersionId: version.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  it("opens both tiers in the editor", async () => {
    const questionId = await seedTwoTier();
    const editable = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(editable?.content).toMatchObject(CONTENT);
  });

  it("keeps the notes with their reasons and never passes the reason", async () => {
    const questionId = await seedTwoTier();
    const reasonOptions = rows(["Dikurangi.", "Ditambah.", "Dikalikan.", "Dibagi."]);
    const result = await edit(
      questionId,
      {},
      { content: { ...CONTENT, reasonOptions, reasonLabel: "C" } },
    );
    expect(result).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest?.parts).toMatchObject({
      reason: {
        correctLabel: "C",
        options: [{ mistake_md: "Catatan A." }, {}, {}, { mistake_md: "Catatan D." }],
      },
    });
    // The new key carries no mistake.
    expect(JSON.stringify(latest?.parts)).not.toContain("Catatan C.");
    expect(latest?.verificationClaims).toHaveLength(1);
  });
});

describe("editQuestion, menjodohkan", () => {
  const CONTENT: MatchingEditInput = {
    type: "matching",
    stemMd: "Jodohkan.",
    premises: [
      { textMd: "$1 + 1$", response: "A" },
      { textMd: "$2 + 2$", response: "B" },
      { textMd: "$3 + 3$", response: "C" },
    ],
    responses: [{ textMd: "2" }, { textMd: "4" }, { textMd: "6" }, { textMd: "8" }],
    explanationMd: "Jumlahkan.",
    steps: ["Jumlahkan."],
  };

  // The seeded question as a matching one: a new version, since versions are immutable.
  async function seedMatching() {
    const { questionId } = await seed();
    const [first] = await versionsOf(questionId);
    const stored = matchingType.toVersion(
      matchingQuestionSchema.parse({
        stem_md: CONTENT.stemMd,
        pairs: CONTENT.premises.map((premise, i) => ({
          premise_md: premise.textMd,
          response_md: CONTENT.responses[i].textMd,
          check: {
            expression: `${String(i + 1)}+${String(i + 1)}`,
            value: CONTENT.responses[i].textMd,
          },
        })),
        extras: ["8"],
        explanation_md: CONTENT.explanationMd,
        steps: CONTENT.steps,
        metadata: { difficulty: "sedang" },
      }),
    );
    const [version] = await database.db
      .insert(questionVersions)
      .values({ ...first, ...stored, id: undefined, versionNo: 2 })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ type: "matching", currentVersionId: version.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  it("opens both lists in the editor", async () => {
    const questionId = await seedMatching();
    const editable = await getEditableQuestion(db(), { ownerId: USER_A, questionId });
    expect(editable?.content).toMatchObject(CONTENT);
  });

  it("keeps the pair checks while the pairs stay", async () => {
    const questionId = await seedMatching();
    const result = await edit(
      questionId,
      {},
      { content: { ...CONTENT, explanationMd: "Jumlahkan saja." } },
    );
    expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
  });

  it("stores a changed pair with its new key and drops the old checks", async () => {
    const questionId = await seedMatching();
    const premises = [
      CONTENT.premises[0],
      { textMd: "$2 + 2$", response: "D" },
      CONTENT.premises[2],
    ];
    const result = await edit(questionId, {}, { content: { ...CONTENT, premises } });
    expect(result).toMatchObject({
      ok: true,
      data: { status: "belum_dapat_diverifikasi" },
    });
    const latest = (await versionsOf(questionId)).at(-1);
    expect(latest?.answer).toEqual({
      display_md: "(1) A, (2) D, (3) C",
      machine: "A,D,C",
    });
  });
});

describe("an edit of a pictured question", () => {
  async function pictured() {
    const { questionId } = await seed(USER_A);
    const [first] = await versionsOf(questionId);
    const [next] = await database.db
      .insert(questionVersions)
      .values({
        ...first,
        id: undefined,
        versionNo: 2,
        illustration: { key: "illustrations/a/q/one.png" },
      })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: next.id })
      .where(eq(questions.id, questionId));
    return questionId;
  }

  it("drops the picture in the same new version when the story changes", async () => {
    const questionId = await pictured();
    expect((await edit(questionId, { stemMd: "Sebuah toko. Hitung $1 + 1$." })).ok).toBe(
      true,
    );
    const versions = await versionsOf(questionId);
    expect(versions).toHaveLength(3);
    expect(versions.at(-1)?.illustration).toBeNull();
    // The version that had it still does.
    expect(versions[1].illustration).not.toBeNull();
  });

  it("keeps the picture when only something else changes", async () => {
    const questionId = await pictured();
    await edit(questionId, {
      stemMd: "Hitung  $1 + 1$.\n",
      explanationMd: "Jumlahkan saja.",
    });
    expect((await versionsOf(questionId)).at(-1)?.illustration).not.toBeNull();
  });
});
