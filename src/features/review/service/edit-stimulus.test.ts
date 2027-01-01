import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";
import {
  aiCalls,
  cpElements,
  curriculumVersions,
  generationRequests,
  generationRuns,
  jobs,
  learningObjectives,
  questions,
  questionSources,
  questionVersions,
  stimuli,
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
  multipleChoiceQuestionSchema,
  persistDrafts,
  questionJson,
  seedCurriculum,
  seedGenerationRequest,
  type AnyDb,
} from "@/features/generation";
import { editStimulus } from "./edit-stimulus";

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
  await d.delete(stimuli);
  await d.delete(generationRuns);
  await d.delete(aiCalls);
  await d.delete(generationRequests);
  await d.delete(jobs);
  await d.delete(learningObjectives);
  await d.delete(topics);
  await d.delete(cpElements);
  await d.delete(curriculumVersions);
});

async function seed({ jobStatus = "succeeded" } = {}) {
  const c = await seedCurriculum(database.db);
  const { requestId, jobId } = await seedGenerationRequest(database.db, {
    ownerId: USER_A,
    quantity: 3,
    ...c,
  });
  const saved = await persistDrafts(db(), {
    ownerId: USER_A,
    requestId,
    topicId: c.topicId,
    sourceRef: c.sourceRef,
    grade: 8,
    difficulty: "sedang",
    run: {
      provider: "groq",
      model: "m",
      promptVersion: "p",
      curriculumVersionId: c.versionId,
      usage: { inputTokens: 1, outputTokens: 1 },
      latencyMs: 1,
    },
    questions: [1, 2, 3].map((n) => multipleChoiceQuestionSchema.parse(questionJson(n))),
    stimulus: { bodyMd: "Tarif Rp2.000." },
    now: NOW,
  });
  await database.db.update(jobs).set({ status: jobStatus }).where(eq(jobs.id, jobId));
  const [stimulus] = await database.db.select().from(stimuli);
  return { ids: saved.questionIds, stimulusId: stimulus.id };
}

const rows = async (ids: string[]) => {
  const all = await database.db.select().from(questions);
  return ids.map((id) => all.find((row) => row.id === id)!);
};
const membersOf = async (ids: string[]) =>
  (await rows(ids)).map((row) => ({ questionId: row.id, rowVersion: row.rowVersion }));
const versionsOf = (questionId: string) =>
  database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.questionId, questionId))
    .orderBy(asc(questionVersions.versionNo));

const edit = async (
  input: { ids: string[]; stimulusId: string },
  patch: Partial<Parameters<typeof editStimulus>[1]> = {},
) =>
  editStimulus(db(), {
    ownerId: USER_A,
    stimulusId: input.stimulusId,
    members: await membersOf(input.ids),
    bodyMd: "Tarif Rp3.000.",
    now: LATER,
    ...patch,
  });

describe("editStimulus", () => {
  it("inserts a new stimulus and a new version of each question of the set", async () => {
    const set = await seed();

    expect(await edit(set)).toMatchObject({ ok: true });

    const all = await database.db.select().from(stimuli);
    expect(all).toHaveLength(2);
    const next = all.find((row) => row.id !== set.stimulusId)!;
    expect(next).toMatchObject({ bodyMd: "Tarif Rp3.000.", kind: "text" });
    for (const id of set.ids) {
      const [first, second, ...rest] = await versionsOf(id);
      expect(rest).toEqual([]);
      // The old version keeps the old stimulus: an assessment pin is unaffected.
      expect(first.stimulusId).toBe(set.stimulusId);
      expect(second).toMatchObject({
        stimulusId: next.id,
        author: "teacher",
        changeKind: "edited",
        stemMd: first.stemMd,
        options: first.options,
        // The claims described the old stimulus.
        verificationClaims: [],
        verificationStatus: "belum_dapat_diverifikasi",
      });
      const sources = await database.db
        .select()
        .from(questionSources)
        .where(eq(questionSources.questionVersionId, second.id));
      expect(sources).toHaveLength(1);
    }
    expect((await rows(set.ids)).map((row) => row.currentVersionId)).toEqual(
      await Promise.all(set.ids.map(async (id) => (await versionsOf(id))[1].id)),
    );
  });

  it("keeps a banked question banked and returns an approved one to review", async () => {
    const set = await seed();
    const [banked, approved] = await rows(set.ids);
    for (const [row, bankedAt] of [
      [banked, NOW],
      [approved, null],
    ] as const) {
      await database.db
        .update(questions)
        .set({
          status: "approved",
          approvedVersionId: row.currentVersionId,
          approvedAt: NOW,
          bankedAt,
        })
        .where(eq(questions.id, row.id));
    }

    await edit(set);

    const [first, second] = await rows(set.ids);
    expect(first.status).toBe("approved");
    expect(first.approvedVersionId).toBe(first.currentVersionId);
    expect(second).toMatchObject({ status: "draft", approvedVersionId: null });
  });

  it("takes a trashed question of the set along, so a restore finds the set whole", async () => {
    const set = await seed();
    const [, , trashed] = set.ids;
    await database.db
      .update(questions)
      .set({ deletedAt: NOW, purgeAfter: LATER })
      .where(eq(questions.id, trashed));

    const result = await edit(set, { members: await membersOf(set.ids.slice(0, 2)) });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const latest = (await versionsOf(trashed)).at(-1);
    expect(latest?.stimulusId).toBe(result.data.stimulusId);
  });

  it("changes nothing when the text is the same", async () => {
    const set = await seed();
    expect(await edit(set, { bodyMd: "Tarif Rp2.000." })).toMatchObject({ ok: true });
    expect(await database.db.select().from(stimuli)).toHaveLength(1);
    expect(await versionsOf(set.ids[0])).toHaveLength(1);
  });

  it.each([
    ["an empty text", { bodyMd: "  " }, "invalid"],
    ["unreadable math", { bodyMd: "$\\frac{1$" }, "invalid"],
    ["another teacher", { ownerId: USER_B }, "notFound"],
  ])("refuses %s, writing nothing", async (_name, patch, code) => {
    const set = await seed();
    expect(await edit(set, patch)).toEqual({ ok: false, error: { code } });
    expect(await database.db.select().from(stimuli)).toHaveLength(1);
  });

  it("refuses when one question changed since the teacher saw it", async () => {
    const set = await seed();
    const members = await membersOf(set.ids);
    members[2].rowVersion += 1;
    expect(await edit(set, { members })).toEqual({
      ok: false,
      error: { code: "stale" },
    });
    expect(await database.db.select().from(stimuli)).toHaveLength(1);
  });

  it("refuses while the request is still being written", async () => {
    const set = await seed({ jobStatus: "running" });
    expect(await edit(set)).toEqual({ ok: false, error: { code: "notReady" } });
  });
});

describe("answer rules of a set", () => {
  it("stay with each question", async () => {
    const set = await seed();
    const rules = { exactness: { kind: "round", places: 1 }, unit: "required" };
    const [first] = await versionsOf(set.ids[0]);
    const [next] = await database.db
      .insert(questionVersions)
      .values({ ...first, id: undefined, versionNo: 2, answerRules: rules })
      .returning({ id: questionVersions.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: next.id })
      .where(eq(questions.id, set.ids[0]));

    expect(await edit(set)).toMatchObject({ ok: true });
    expect((await versionsOf(set.ids[0])).at(-1)?.answerRules).toEqual(rules);
    expect((await versionsOf(set.ids[1])).at(-1)?.answerRules).toBeNull();
  });
});

describe("pictures of a set", () => {
  it("are dropped when the shared text changes", async () => {
    const set = await seed();
    const [first] = await versionsOf(set.ids[0]);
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
      .where(eq(questions.id, set.ids[0]));

    expect(await edit(set)).toMatchObject({ ok: true });
    expect((await versionsOf(set.ids[0])).at(-1)?.illustration).toBeNull();
  });
});

describe("editStimulus, the hourly limit", () => {
  const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
  type Set = Awaited<ReturnType<typeof seed>>;

  // One edit a minute, each of the stimulus the one before produced.
  async function editTimes(set: Set, times: number): Promise<Set> {
    let current = set;
    for (let n = 1; n <= times; n += 1) {
      const result = await edit(current, { bodyMd: `Tarif ${String(n)}.`, now: at(n) });
      if (!result.ok) throw new Error(`edit ${String(n)}: ${result.error.code}`);
      current = { ...current, stimulusId: result.data.stimulusId };
    }
    return current;
  }
  const counts = async () => [
    (await database.db.select().from(stimuli)).length,
    (await database.db.select().from(questionVersions)).length,
  ];

  it("refuses the 31st edit within an hour and changes nothing", async () => {
    const set = await editTimes(await seed(), 30);
    const before = await counts();
    const members = await rows(set.ids);

    expect(await edit(set, { bodyMd: "Satu lagi.", now: at(31) })).toEqual({
      ok: false,
      error: { code: "hourlyLimit" },
    });
    expect(await counts()).toEqual(before);
    expect(await rows(set.ids)).toEqual(members);
    // Saving the text as it stands is no edit, so it is not refused.
    expect(await edit(set, { bodyMd: "Tarif 30.", now: at(31) })).toMatchObject({
      ok: true,
    });
    // The first edit has left the window.
    expect(await edit(set, { bodyMd: "Satu lagi.", now: at(61) })).toMatchObject({
      ok: true,
    });
  });

  it("counts edits, not the sets that were generated", async () => {
    const set = await seed();
    for (let n = 0; n < 30; n += 1) {
      await database.db
        .insert(stimuli)
        .values({ ownerId: USER_A, kind: "text", bodyMd: "Lain.", createdAt: NOW });
    }
    expect(await edit(set, { now: at(1) })).toMatchObject({ ok: true });
  });
});
