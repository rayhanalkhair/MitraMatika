// A version can carry "the shared quota was used up" from an earlier version without ever having
// had a job of its own. Every way of getting there must still work.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asc, desc, eq } from "drizzle-orm";
import {
  aiCalls,
  jobs,
  questions,
  questionVersions,
  verificationRuns,
} from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { restoreVersion } from "@/features/bank";
import {
  removePicture,
  requestPicture,
  seedCurriculum,
  SOLVE_QUOTA,
  type AnyDb,
} from "@/features/generation";
import type { McEditInput } from "../schema/edit-input";
import { createOwnQuestion } from "./create-own-question";
import { editQuestion } from "./edit-question";
import {
  createOwnCheckHandler,
  getOwnCheck,
  OWN_CHECK_JOB,
  queueOwnCheck,
  recheckOwnQuestion,
} from "./own-check";
import { scriptedOwnCheckGateway } from "./own-check-scripted";

let database: TestDatabase;
let topicId: string;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);
const db = () => database.db as unknown as AnyDb;

const MC: McEditInput = {
  stemMd: "Sebuah kebun bunga berada di belakang rumah. Berapakah 2 + 2?",
  options: (["A", "B", "C", "D"] as const).map((label, i) => ({
    label,
    textMd: String(i + 3),
  })),
  correctLabel: "B",
  answerDisplayMd: "4",
  explanationMd: "",
  steps: [],
  level: null,
};

beforeAll(async () => {
  database = await createTestDatabase();
  topicId = (await seedCurriculum(database.db)).topicId;
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(async () => {
  const d = database.db;
  await d.delete(verificationRuns);
  await d.delete(questions);
  await d.delete(aiCalls);
  await d.delete(jobs);
  vi.restoreAllMocks();
});

const questionOf = async (id: string) =>
  (await database.db.select().from(questions).where(eq(questions.id, id)))[0];
const checkJobs = () =>
  database.db
    .select()
    .from(jobs)
    .where(eq(jobs.type, OWN_CHECK_JOB))
    .orderBy(asc(jobs.createdAt));

async function runLatestCheck() {
  const job = (await checkJobs()).at(-1);
  if (!job) throw new Error("no job");
  await createOwnCheckHandler({
    db: db(),
    gatewayFor: (_budget, version) => scriptedOwnCheckGateway(version, 0),
    now: () => at(1),
  })({
    job: { ...job, lockToken: crypto.randomUUID() },
    ownerId: job.ownerId,
    progress: null,
    correlationId: job.correlationId,
    deadline: at(5).getTime(),
  });
  await database.db.update(jobs).set({ status: "succeeded" }).where(eq(jobs.id, job.id));
}

// Saved, and its check refused because the day's shared quota was used up.
async function refused() {
  const questionId = crypto.randomUUID();
  const saved = await createOwnQuestion(db(), {
    ownerId: USER_A,
    questionId,
    grade: 8,
    topicId,
    difficulty: "sedang",
    content: MC,
    afterSave: async (tx, target) => {
      await queueOwnCheck(tx, { ...target, now: NOW });
    },
    now: NOW,
  });
  if (!saved.ok) throw new Error(JSON.stringify(saved.error));
  await database.db.insert(aiCalls).values({
    ownerId: USER_A,
    task: "solve_independent",
    provider: "groq",
    model: SOLVE_QUOTA.model,
    promptVersion: "x",
    inputTokens: SOLVE_QUOTA.perDay,
    outputTokens: 0,
    outcome: "ok",
    createdAt: NOW,
  });
  await runLatestCheck();
  return saved.data;
}

async function edit(questionId: string, content: Partial<McEditInput>) {
  const result = await editQuestion(db(), {
    ownerId: USER_A,
    questionId,
    expectedRowVersion: (await questionOf(questionId)).rowVersion,
    content: { ...MC, ...content },
    now: at(2),
  });
  if (!result.ok) throw new Error(result.error.code);
}

const recheck = (questionId: string, minutes: number) =>
  recheckOwnQuestion(db(), { ownerId: USER_A, questionId, now: at(minutes) });

const stateOf = async (questionId: string) =>
  (await getOwnCheck(db(), { ownerId: USER_A, questionId, now: at(3) })).state;

async function withoutPicture(questionId: string) {
  const removed = await removePicture(db(), {
    ownerId: USER_A,
    questionId,
    expectedRowVersion: (await questionOf(questionId)).rowVersion,
    now: at(2),
  });
  expect(removed.ok).toBe(true);
}

describe("after the check was refused for the shared quota", () => {
  it("is not tried again at once, and is a little later", async () => {
    const { questionId } = await refused();
    expect(await recheck(questionId, 2)).toBe("budget");
    expect(await recheck(questionId, 7)).toBe("queued");
  });

  it.each([
    ["only the text", { explanationMd: "Jumlahkan." }],
    ["the maths", { stemMd: "Sebuah kebun bunga. Berapakah 3 + 1?" }],
  ])("saves an edit of %s and queues the new version", async (_name, change) => {
    const { questionId } = await refused();
    await edit(questionId, change);
    expect(await checkJobs()).toHaveLength(2);
    expect(await stateOf(questionId)).toBe("checking");
    expect(await recheck(questionId, 3)).toBe("skipped");
  });

  it("restores an earlier version and queues it", async () => {
    const { questionId, versionId } = await refused();
    await edit(questionId, { explanationMd: "Jumlahkan." });
    await database.db.update(jobs).set({ status: "succeeded" });
    const restored = await restoreVersion(db(), {
      ownerId: USER_A,
      questionId,
      versionId,
      expectedRowVersion: (await questionOf(questionId)).rowVersion,
      now: at(3),
    });
    expect(restored.ok).toBe(true);
    expect(await stateOf(questionId)).toBe("checking");
  });

  it("can be tried again after a picture is removed", async () => {
    const { questionId, versionId } = await refused();
    // An own question is refused a picture, so one is put on the version directly.
    expect(
      await requestPicture(db(), {
        ownerId: USER_A,
        questionId,
        now: at(2),
        available: () => true,
      }),
    ).toEqual({ ok: false, error: "material" });
    const [version] = await database.db
      .select()
      .from(questionVersions)
      .where(eq(questionVersions.id, versionId));
    const [pictured] = await database.db
      .insert(questionVersions)
      .values({
        ...version,
        id: undefined,
        versionNo: 2,
        changeKind: "illustrated",
        illustration: {
          key: "k",
          contentType: "image/png",
          width: 32,
          height: 24,
          bytes: 1,
          alt: "Gambar",
          promptHash: "h",
        },
      })
      .returning({ id: questionVersions.id });
    const [run] = await database.db
      .select()
      .from(verificationRuns)
      .where(eq(verificationRuns.questionVersionId, versionId))
      .orderBy(desc(verificationRuns.createdAt))
      .limit(1);
    await database.db
      .insert(verificationRuns)
      .values({ ...run, id: undefined, questionVersionId: pictured.id });
    await database.db
      .update(questions)
      .set({ currentVersionId: pictured.id, approvedVersionId: pictured.id });
    await withoutPicture(questionId);
    expect(await stateOf(questionId)).toBe("failed");
    expect(await recheck(questionId, 3)).toBe("queued");
    expect(await stateOf(questionId)).toBe("checking");
  });

  it("can be tried again when no job of this content is left", async () => {
    const { questionId } = await refused();
    await database.db.delete(aiCalls);
    await database.db.delete(jobs);
    expect(await recheck(questionId, 2)).toBe("queued");
  });
});
