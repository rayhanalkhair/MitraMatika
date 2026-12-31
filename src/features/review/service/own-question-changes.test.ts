// An own question has no review page to go back to: whatever changes it, it stays in the bank.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc } from "drizzle-orm";
import {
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
import { requestRegeneration, seedCurriculum, type AnyDb } from "@/features/generation";
import { restoreVersion } from "@/features/bank";
import type { McEditInput } from "../schema/edit-input";
import { createOwnQuestion } from "./create-own-question";
import { editQuestion, getEditableQuestion } from "./edit-question";

let database: TestDatabase;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const LATER = new Date("2026-12-31T04:00:00.000Z");
const db = () => database.db as unknown as AnyDb;
const QUESTION = "00000000-0000-4000-8000-000000000001";

const CONTENT: McEditInput = {
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "",
  steps: [],
  level: null,
};
const WRONG: McEditInput = {
  ...CONTENT,
  options: CONTENT.options.map((option) =>
    option.label === "C" ? { ...option, textMd: "2" } : option,
  ),
};
const NOTE = "Sengaja: soal jebakan.";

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
  const curriculum = await seedCurriculum(database.db);
  const created = await createOwnQuestion(db(), {
    ownerId: USER_A,
    questionId: QUESTION,
    grade: 8,
    topicId: curriculum.topicId,
    difficulty: "sedang",
    content: CONTENT,
    now: NOW,
  });
  if (!created.ok) throw new Error(created.error.code);
});

const load = async () => (await database.db.select().from(questions))[0];
const versions = () =>
  database.db.select().from(questionVersions).orderBy(asc(questionVersions.versionNo));

const edit = async (content: McEditInput, note?: string) =>
  editQuestion(db(), {
    ownerId: USER_A,
    questionId: QUESTION,
    expectedRowVersion: (await load()).rowVersion,
    content,
    note,
    now: LATER,
  });

describe("changes to an own question", () => {
  it("is editable, with the Pembahasan left empty", async () => {
    const editable = await getEditableQuestion(db(), {
      ownerId: USER_A,
      questionId: QUESTION,
    });
    expect(editable).toMatchObject({ own: true, banked: true });
    const result = await edit({ ...CONTENT, stemMd: "Berapa $1 + 1$?" });
    expect(result).toMatchObject({ ok: true });
    expect(await load()).toMatchObject({ status: "approved", bankedAt: NOW });
  });

  it("follows the marked option for the final answer", async () => {
    await edit({ ...CONTENT, correctLabel: "C" });
    expect((await versions())[1].answer).toMatchObject({
      correctLabel: "C",
      display_md: "3",
    });
  });

  it("asks for a note before a contradicted edit, writing nothing", async () => {
    expect(await edit(WRONG)).toMatchObject({
      ok: false,
      error: { code: "findings" },
    });
    expect(await edit(WRONG, "pendek")).toEqual({
      ok: false,
      error: { code: "invalidNote" },
    });
    expect(await versions()).toHaveLength(1);
  });

  it("stays in the bank with the note of a contradicted edit", async () => {
    const result = await edit(WRONG, NOTE);
    expect(result).toMatchObject({ ok: true, data: { status: "ketidaksesuaian" } });
    const versionId = result.ok ? result.data.versionId : "";
    expect(await load()).toMatchObject({
      status: "approved",
      bankedAt: NOW,
      approvedVersionId: versionId,
      approvalOverride: { note: NOTE, versionId, at: LATER.toISOString() },
    });
  });

  it("stays in the bank when a contradicted version is restored", async () => {
    await edit(WRONG, NOTE);
    const contradicted = (await versions())[1];
    await edit(CONTENT);
    const restored = await restoreVersion(db(), {
      ownerId: USER_A,
      questionId: QUESTION,
      versionId: contradicted.id,
      expectedRowVersion: (await load()).rowVersion,
      now: LATER,
    });
    expect(restored).toMatchObject({ ok: true });
    const question = await load();
    expect(question).toMatchObject({ status: "approved", bankedAt: NOW });
    expect(question.approvedVersionId).toBe(question.currentVersionId);
  });

  it("is never sent to be written again by the AI", async () => {
    const result = await requestRegeneration(db(), {
      ownerId: USER_A,
      questionId: QUESTION,
      hint: null,
      now: LATER,
    });
    expect(result).toEqual({ ok: false, error: { reason: "not_found" } });
    expect(await database.db.select().from(jobs)).toEqual([]);
  });
});
