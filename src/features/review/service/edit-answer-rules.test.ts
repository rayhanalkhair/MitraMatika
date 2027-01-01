// What an edit does with a question's answer rule, and with what depends on it.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import {
  aiCalls,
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
  type TestDatabase,
} from "@/lib/db/test-harness";
import { insertVerificationRun, seedCurriculum, type AnyDb } from "@/features/generation";
import { toAnswerRulesValue } from "@/components/forms/answer-rules-form";
import type { AnswerRules } from "@/lib/answer-rules";
import {
  editFormSchemaFor,
  type EssayEditInput,
  type ShortAnswerEditInput,
} from "../schema/edit-input";
import { createOwnQuestion } from "./create-own-question";
import { editQuestion, getEditableQuestion } from "./edit-question";
import { getOwnCheck } from "./own-check";

let database: TestDatabase;
let curriculum: Awaited<ReturnType<typeof seedCurriculum>>;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const LATER = new Date("2026-12-31T04:00:00.000Z");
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
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
  curriculum = await seedCurriculum(database.db);
});

const EXACT: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };
const round = (places: 0 | 1 | 2 | 3): AnswerRules => ({
  exactness: { kind: "round", places },
  unit: "required",
});
const NEAR: AnswerRules = {
  exactness: { kind: "tolerance", amount: "0.5" },
  unit: "optional",
};

const SHORT: ShortAnswerEditInput = {
  type: "short_answer",
  stemMd: "Berapakah $22 : 3$?",
  answerDisplayMd: "22/3",
  unit: "",
  accepted: [],
  explanationMd: "Bagi kedua bilangan.",
  steps: ["Bagi."],
};

const ESSAY: EssayEditInput = {
  type: "essay",
  stemMd: "Berapakah $22 : 3$? Jelaskan.",
  answerDisplayMd: "Hasilnya $22/3$.",
  keyPoints: ["Menulis pembagian.", "Menghitung hasil."],
  explanationMd: "Bagi kedua bilangan.",
  steps: ["Bagi."],
};

const CLAIM = { type: "numeric_eval", expression: "22/3", expected: "22/3" };

interface Stored {
  own?: boolean;
  rules?: AnswerRules | null;
  machine?: string;
  display?: string;
  unit?: string | null;
  claims?: unknown[];
  crossCheck?: Record<string, unknown> | null;
  checks?: { type: string; status: string; detail: string }[];
  status?: "terverifikasi" | "ketidaksesuaian" | "belum_dapat_diverifikasi";
}

// A question whose current version holds exactly what a case needs: versions are immutable, so a
// second one is inserted beside the one an own save made.
async function seed(content: ShortAnswerEditInput | EssayEditInput, stored: Stored = {}) {
  const made = await createOwnQuestion(db(), {
    ownerId: USER_A,
    questionId: crypto.randomUUID(),
    grade: 8,
    topicId: curriculum.topicId,
    difficulty: "sedang",
    content: { ...content, answerRules: null },
    now: NOW,
  });
  if (!made.ok) throw new Error(JSON.stringify(made.error));
  const { questionId } = made.data;
  const [first] = await versionsOf(questionId);
  const parts = first.parts as Record<string, unknown>;
  const [version] = await database.db
    .insert(questionVersions)
    .values({
      ...first,
      id: undefined,
      versionNo: 2,
      answer: {
        display_md: stored.display ?? content.answerDisplayMd,
        machine: stored.machine ?? "22/3",
      },
      parts: stored.unit === undefined ? parts : { ...parts, unit: stored.unit },
      answerRules: stored.rules ?? null,
      verificationClaims: stored.claims ?? [],
    })
    .returning({ id: questionVersions.id });
  await insertVerificationRun(db(), {
    ownerId: USER_A,
    versionId: version.id,
    verifierVersion: "test",
    status: stored.status ?? "belum_dapat_diverifikasi",
    checks: stored.checks ?? [],
    crossCheck: stored.crossCheck ?? null,
    now: NOW,
  });
  await database.db
    .update(questions)
    .set({
      currentVersionId: version.id,
      approvedVersionId: version.id,
      origin: stored.own ? "manual" : "generated",
    })
    .where(eq(questions.id, questionId));
  return questionId;
}

const versionsOf = (questionId: string) =>
  database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.questionId, questionId))
    .orderBy(asc(questionVersions.versionNo));

const latestOf = async (questionId: string) => (await versionsOf(questionId)).at(-1)!;

async function runOf(questionId: string) {
  const { id } = await latestOf(questionId);
  const [run] = await database.db
    .select()
    .from(verificationRuns)
    .where(eq(verificationRuns.questionVersionId, id));
  return run;
}

async function save(
  questionId: string,
  content: ShortAnswerEditInput | EssayEditInput,
  note?: string,
) {
  const [question] = await database.db
    .select()
    .from(questions)
    .where(eq(questions.id, questionId));
  return editQuestion(db(), {
    ownerId: USER_A,
    questionId,
    expectedRowVersion: question.rowVersion,
    content,
    note,
    now: LATER,
  });
}

const BOTH = [
  ["short_answer", SHORT, "8"],
  ["essay", ESSAY, "Hasilnya delapan."],
] as const;

describe("the rule an edit stores", () => {
  describe.each(BOTH)("%s", (_type, content, other) => {
    it.each([
      ["the same answer", {}],
      ["a changed answer", { answerDisplayMd: other }],
    ])("keeps the stored rule when left out, with %s", async (_name, patch) => {
      const id = await seed(content, { rules: NEAR });
      expect(await save(id, { ...content, ...patch })).toMatchObject({ ok: true });
      expect((await latestOf(id)).answerRules).toEqual(NEAR);
    });

    it("drops the rule when null is sent", async () => {
      const id = await seed(content, { rules: NEAR });
      await save(id, { ...content, answerRules: null });
      expect((await latestOf(id)).answerRules).toBeNull();
    });

    it("stores the rule that is sent", async () => {
      const id = await seed(content, { rules: NEAR });
      await save(id, { ...content, answerDisplayMd: other, answerRules: EXACT });
      expect((await latestOf(id)).answerRules).toEqual(EXACT);
    });

    it("gives no rule to a question saved without one", async () => {
      const id = await seed(content);
      await save(id, { ...content, answerDisplayMd: other });
      expect((await latestOf(id)).answerRules).toBeNull();
    });

    it("gives the rule back to the editor", async () => {
      const id = await seed(content, { rules: NEAR });
      const editable = await getEditableQuestion(db(), {
        ownerId: USER_A,
        questionId: id,
      });
      expect(editable?.content).toMatchObject({ answerRules: NEAR });
    });

    it("is accepted by the form, and an unreadable rule is not", () => {
      const raw = {
        ...content,
        accepted: "",
        keyPoints: content.type === "essay" ? content.keyPoints.join("\n") : undefined,
        steps: [],
      };
      const form = editFormSchemaFor(raw);
      // The form takes what the control holds and makes the rule of it.
      const held = toAnswerRulesValue(NEAR);
      expect(form.parse({ ...raw, answerRules: held })).toMatchObject({
        answerRules: NEAR,
      });
      const bad = { ...held, kind: "round", places: 7 };
      expect(form.safeParse({ ...raw, answerRules: bad }).success).toBe(false);
    });
  });
});

describe("typing the rounding of an isian singkat", () => {
  const solved = { verdict: "agree", machine: "22/3" };

  it.each([
    [0, "7"],
    [1, "7,3"],
    [2, "7,33"],
  ] as const)(
    "keeps the exact value, its claims and the second solve under %i decimals",
    async (places, typed) => {
      const id = await seed(SHORT, { claims: [CLAIM], crossCheck: solved });
      const result = await save(id, {
        ...SHORT,
        answerDisplayMd: typed,
        answerRules: round(places),
      });
      expect(result).toMatchObject({ ok: true, data: { status: "terverifikasi" } });
      expect(await latestOf(id)).toMatchObject({
        answer: { display_md: typed, machine: "22/3" },
        verificationClaims: [CLAIM],
      });
      expect((await runOf(id)).crossCheck).toMatchObject(solved);
    },
  );

  it("keeps the second solve of an own question and asks for no new one", async () => {
    const id = await seed(SHORT, { own: true, rules: round(1), crossCheck: solved });
    await save(id, { ...SHORT, answerDisplayMd: "7,3" });
    expect((await latestOf(id)).answer).toEqual({ display_md: "7,3", machine: "22/3" });
    expect((await runOf(id)).crossCheck).toMatchObject(solved);
    expect(await database.db.select().from(jobs)).toEqual([]);
  });

  it.each([
    ["stem", { stemMd: "Berapakah $21,9 : 3$?" }],
    ["unit", { unit: "cm" }],
  ])("follows the typed answer when the %s changes too", async (_name, patch) => {
    const id = await seed(SHORT, {
      rules: round(1),
      claims: [CLAIM],
      crossCheck: solved,
    });
    await save(id, { ...SHORT, ...patch, answerDisplayMd: "7,3" });
    expect(await latestOf(id)).toMatchObject({
      answer: { machine: "7.3" },
      verificationClaims: [],
    });
    expect((await runOf(id)).crossCheck).toBeNull();
  });

  it.each([
    ["another value", round(1), "7,4", "7.4"],
    ["an exact rule", EXACT, "7,33", "7.33"],
    ["no rule", null, "7,33", "7.33"],
  ])("follows the typed answer under %s", async (_name, rules, typed, machine) => {
    const id = await seed(SHORT, { rules, claims: [CLAIM] });
    await save(id, { ...SHORT, answerDisplayMd: typed });
    expect(await latestOf(id)).toMatchObject({
      answer: { machine },
      verificationClaims: [],
    });
  });
});

describe("a key that contradicts its own rule", () => {
  const STORED = { display: "7,4", machine: "7.4" };
  const SENT = { ...SHORT, answerDisplayMd: "7,4", answerRules: round(0) };

  it("is a finding on a generated question", async () => {
    const id = await seed(SHORT, STORED);
    expect(await save(id, SENT)).toMatchObject({
      ok: true,
      data: { status: "ketidaksesuaian" },
    });
  });

  it("needs a note on an own question", async () => {
    const id = await seed(SHORT, { ...STORED, own: true });
    expect(await save(id, SENT)).toMatchObject({
      ok: false,
      error: { code: "findings" },
    });
    expect(await versionsOf(id)).toHaveLength(2);
    expect(await save(id, SENT, "Sengaja begitu.")).toMatchObject({
      ok: true,
      data: { status: "ketidaksesuaian" },
    });
    expect((await latestOf(id)).answerRules).toEqual(round(0));
  });
});

describe("a key that is a rounding, under a rule that is none", () => {
  const ROUNDED = { display: "7,3", machine: "22/3" };
  const KEPT = { ...SHORT, answerDisplayMd: "7,3" };

  it.each([
    ["no rule", null],
    ["a tolerance", NEAR],
  ])("is fine under %s", async (_name, answerRules) => {
    const id = await seed(SHORT, { ...ROUNDED, rules: round(1) });
    const saved = await save(id, { ...KEPT, answerRules });
    expect(saved).toMatchObject({ ok: true });
    expect((await runOf(id)).status).not.toBe("ketidaksesuaian");
  });

  it("is a finding that names the exact value when the rule asks for it", async () => {
    const id = await seed(SHORT, { ...ROUNDED, rules: round(1) });
    await save(id, { ...KEPT, answerRules: EXACT });
    const run = await runOf(id);
    expect(run.status).toBe("ketidaksesuaian");
    expect(JSON.stringify(run.checks)).toContain(
      "Kunci jawaban adalah pembulatan. Nilai tepatnya 22/3.",
    );
  });
});

describe("a rule that is not what the question asks for", () => {
  const ASKED = { ...SHORT, stemMd: "Berapakah $22 : 3$? Bulatkan sampai satu desimal." };
  const MESSAGE =
    "Soal meminta pembulatan sampai 1 desimal, tetapi aturan jawabannya sampai 2 desimal.";

  it("is a finding, for both types", async () => {
    for (const content of [
      { ...ASKED, answerDisplayMd: "7,33" },
      { ...ESSAY, stemMd: ASKED.stemMd },
    ]) {
      const id = await seed(content);
      await save(id, { ...content, answerRules: round(2) });
      const run = await runOf(id);
      expect(run.status).toBe("ketidaksesuaian");
      expect(JSON.stringify(run.checks)).toContain(MESSAGE);
    }
  });

  it("is none when both ask for the same", async () => {
    const content = { ...ASKED, answerDisplayMd: "7,3" };
    const id = await seed(content);
    await save(id, { ...content, answerRules: round(1) });
    expect((await runOf(id)).status).not.toBe("ketidaksesuaian");
  });
});

describe("a changed rule judges the stored second solve again", () => {
  const SENTENCE = "Aplikasi mendapat 7,4, kunci Anda 22/3.";
  const disagreed = {
    provider: "groq",
    model: "m",
    verdict: "disagree",
    machine: "7.4",
  };

  it("turns a disagreement into agreement and back, asking no AI", async () => {
    const id = await seed(SHORT, {
      own: true,
      rules: EXACT,
      status: "ketidaksesuaian",
      crossCheck: { ...disagreed, sentence: SENTENCE },
      checks: [{ type: "cross_check", status: "fail", detail: SENTENCE }],
    });
    const state = () =>
      getOwnCheck(db(), { ownerId: USER_A, questionId: id, now: LATER });

    expect(await save(id, { ...SHORT, answerRules: round(0) })).toMatchObject({
      ok: true,
    });
    const agreed = await runOf(id);
    expect(agreed.status).not.toBe("ketidaksesuaian");
    expect(agreed.crossCheck).toEqual({ ...disagreed, verdict: "agree" });
    expect(JSON.stringify(agreed.checks)).not.toContain(SENTENCE);
    expect(await state()).toEqual({ state: "agreed" });

    const back = { ...SHORT, answerRules: EXACT };
    expect(await save(id, back)).toMatchObject({
      ok: false,
      error: { code: "findings" },
    });
    await save(id, back, "Saya yakin.");
    const refused = await runOf(id);
    expect(refused).toMatchObject({ status: "ketidaksesuaian" });
    expect(refused.crossCheck).toEqual({ ...disagreed, sentence: SENTENCE });
    expect(await state()).toMatchObject({
      state: "confirmed",
      ai: true,
      sentence: SENTENCE,
    });
    expect(await database.db.select().from(jobs)).toEqual([]);
    expect(await database.db.select().from(aiCalls)).toEqual([]);
  });

  it("judges a generated question the same way", async () => {
    const id = await seed(SHORT, { crossCheck: disagreed });
    await save(id, { ...SHORT, answerRules: round(0) });
    expect((await runOf(id)).crossCheck).toEqual({ ...disagreed, verdict: "agree" });
    await save(id, { ...SHORT, answerRules: null });
    expect(await runOf(id)).toMatchObject({
      status: "ketidaksesuaian",
      crossCheck: disagreed,
    });
  });

  it("reads an own uraian's value from the answer shown", async () => {
    const id = await seed(
      { ...ESSAY, answerDisplayMd: "22/3" },
      { own: true, machine: "1", crossCheck: disagreed },
    );
    await save(id, { ...ESSAY, answerDisplayMd: "22/3", answerRules: round(0) });
    expect((await runOf(id)).crossCheck).toMatchObject({ verdict: "agree" });
  });

  it("leaves a value that was cut short", async () => {
    const cut = { ...disagreed, machine: `7.4${"0".repeat(97)}` };
    const id = await seed(SHORT, { crossCheck: cut });
    await save(id, { ...SHORT, answerRules: round(0) });
    expect((await runOf(id)).crossCheck).toEqual(cut);
  });

  it("drops an agreement that only rounding gave when its value was cut short", async () => {
    const cut = { ...disagreed, verdict: "agree", machine: `7.4${"0".repeat(97)}` };
    const id = await seed(SHORT, { rules: round(0), crossCheck: cut });
    await save(id, { ...SHORT, answerRules: EXACT });
    expect((await runOf(id)).crossCheck).toEqual({ ...cut, verdict: "unknown" });
  });

  it("leaves a run that has no value", async () => {
    const none = { verdict: "unknown", reason: "unavailable", cause: "budget" };
    const id = await seed(SHORT, { crossCheck: none });
    await save(id, { ...SHORT, answerRules: round(0) });
    expect((await runOf(id)).crossCheck).toEqual(none);
  });
});

describe("the unit of an uraian", () => {
  const solved = { verdict: "agree", machine: "22/3" };
  const stored = { unit: "cm", claims: [CLAIM], crossCheck: solved };
  const unitOf = async (id: string) =>
    ((await latestOf(id)).parts as { unit: string | null }).unit;

  it("goes to the editor", async () => {
    const id = await seed(ESSAY, stored);
    const editable = await getEditableQuestion(db(), {
      ownerId: USER_A,
      questionId: id,
    });
    expect(editable?.content).toMatchObject({ unit: "cm", answerRules: null });
  });

  it.each([
    ["is left out", {}],
    ["is sent unchanged", { unit: "cm" }],
  ])("stays, with what was checked, when it %s", async (_name, patch) => {
    const id = await seed(ESSAY, stored);
    await save(id, { ...ESSAY, ...patch });
    expect(await unitOf(id)).toBe("cm");
    expect((await latestOf(id)).verificationClaims).toEqual([CLAIM]);
    expect((await runOf(id)).crossCheck).toMatchObject(solved);
  });

  it.each([
    ["m", "m"],
    ["", null],
  ])("set to %j is changed maths", async (sent, kept) => {
    const id = await seed(ESSAY, stored);
    await save(id, { ...ESSAY, unit: sent });
    expect(await unitOf(id)).toBe(kept);
    expect((await latestOf(id)).verificationClaims).toEqual([]);
    expect((await runOf(id)).crossCheck).toBeNull();
  });

  it("is refused when its math does not parse", async () => {
    const id = await seed(ESSAY);
    expect(await save(id, { ...ESSAY, unit: "$\\frac{1$" })).toEqual({
      ok: false,
      error: { code: "invalid", fields: ["unit"] },
    });
  });
});
