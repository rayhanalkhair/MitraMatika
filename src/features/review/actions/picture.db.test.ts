// The actions against a real database: what a hand-made call can and cannot do.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { jobs, questions, questionVersions, usageEvents } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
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

const holder = vi.hoisted((): { db: unknown } => ({ db: null }));
vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: () =>
    Promise.resolve({
      ok: true,
      data: { userId: "11111111-1111-1111-1111-111111111111" },
    }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => holder.db }));
vi.mock("@/lib/events", () => ({ audit: () => Promise.resolve(true) }));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: vi.fn() }));

import { addPictureAction, replacePictureAction } from "./picture";

const NOW = new Date("2026-12-14T10:00:00Z");
let database: TestDatabase;
let curriculum: Awaited<ReturnType<typeof seedCurriculum>>;

beforeAll(async () => {
  database = await createTestDatabase();
  holder.db = database.db;
  curriculum = await seedCurriculum(database.db);
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});
beforeEach(() => {
  vi.stubEnv("CLOUDFLARE_AI_TOKEN", "t");
  vi.stubEnv("R2_ACCOUNT_ID", "0123456789abcdef0123456789abcdef");
});

// A question with a story, with or without a picture, as a draft or saved to the bank.
async function seed({ pictured = false, saved = false } = {}) {
  const { requestId } = await seedGenerationRequest(database.db, {
    ownerId: USER_A,
    quantity: 1,
    ...curriculum,
  });
  const db = database.db as unknown as AnyDb;
  const [id] = (
    await persistDrafts(db, {
      ownerId: USER_A,
      requestId,
      topicId: curriculum.topicId,
      sourceRef: curriculum.sourceRef,
      grade: 8,
      difficulty: "sedang",
      run: {
        provider: "groq",
        model: "m",
        promptVersion: "p",
        curriculumVersionId: curriculum.versionId,
        usage: { inputTokens: 1, outputTokens: 1 },
        latencyMs: 1,
      },
      questions: [
        multipleChoiceQuestionSchema.parse({
          ...questionJson(1),
          stem_md: "Sebuah kebun ada di belakang rumah. Hitung $1 + 1$.",
        }),
      ],
      now: NOW,
    })
  ).questionIds;
  await database.db.update(jobs).set({ status: "succeeded" });
  let [version] = await database.db
    .select()
    .from(questionVersions)
    .where(eq(questionVersions.questionId, id));
  if (pictured) {
    [version] = await database.db
      .insert(questionVersions)
      .values({
        ...version,
        id: undefined,
        versionNo: 2,
        illustration: {
          key: `illustrations/${USER_A}/${id}/a.png`,
          contentType: "image/png",
          width: 4,
          height: 3,
          bytes: 1,
          alt: "",
          promptHash: "",
        },
      })
      .returning();
  }
  await database.db
    .update(questions)
    .set({
      currentVersionId: version.id,
      ...(saved
        ? {
            status: "approved",
            approvedVersionId: version.id,
            approvedAt: NOW,
            bankedAt: NOW,
          }
        : {}),
    })
    .where(eq(questions.id, id));
  return id;
}

const queued = async () =>
  (await database.db.select().from(jobs).where(eq(jobs.type, "illustrate_question")))
    .length;
const charged = async () => (await database.db.select().from(usageEvents)).length;

describe("addPictureAction called directly", () => {
  it.each([
    ["a draft", false],
    ["a question saved to the bank", true],
  ])(
    "refuses %s that already has a picture, and charges nothing",
    async (_name, saved) => {
      const questionId = await seed({ pictured: true, saved });
      const before = await queued();
      expect(await addPictureAction({ questionId })).toEqual({
        ok: false,
        reason: "hasPicture",
      });
      expect(await queued()).toBe(before);
      expect(await charged()).toBe(0);
    },
  );

  it("queues one for a question without a picture", async () => {
    const questionId = await seed();
    expect((await addPictureAction({ questionId })).ok).toBe(true);
  });
});

describe("replacePictureAction", () => {
  it("replaces a draft's picture", async () => {
    const questionId = await seed({ pictured: true });
    expect((await replacePictureAction({ questionId })).ok).toBe(true);
  });

  it("refuses a question with no picture, and one saved to the bank", async () => {
    const plain = await seed();
    const saved = await seed({ pictured: true, saved: true });
    const before = await queued();
    expect(await replacePictureAction({ questionId: plain })).toEqual({
      ok: false,
      reason: "noPicture",
    });
    expect(await replacePictureAction({ questionId: saved })).toEqual({
      ok: false,
      reason: "saved",
    });
    expect(await queued()).toBe(before);
    expect(await charged()).toBe(0);
  });
});
