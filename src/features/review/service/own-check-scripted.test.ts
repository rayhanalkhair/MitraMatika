// The demo's and the e2e tests' AI, through the real check for every type: it agrees, disagrees
// for BEDA and is unavailable for GAGAL, and a disagreement says what was found.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { aiCalls, jobs } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { seedCurriculum, type AnyDb } from "@/features/generation";
import type { EditInput } from "../schema/edit-input";
import { createOwnQuestion } from "./create-own-question";
import { createOwnCheckHandler, getOwnCheck, queueOwnCheck } from "./own-check";
import { scriptedOwnCheckGateway } from "./own-check-scripted";

let database: TestDatabase;
let topicId: string;
const NOW = new Date("2026-12-31T03:00:00.000Z");
const db = () => database.db as unknown as AnyDb;

beforeAll(async () => {
  database = await createTestDatabase();
  topicId = (await seedCurriculum(database.db)).topicId;
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});

const options = (texts: string[]) =>
  texts.map((textMd, i) => ({ label: (["A", "B", "C", "D"] as const)[i], textMd }));
const common = { explanationMd: "", steps: [] };

const TYPES: [string, (mark: string) => EditInput, string | null][] = [
  [
    "multiple_choice",
    (mark) => ({
      ...common,
      stemMd: `Berapa 1 + 1? ${mark}`,
      options: options(["1", "2", "3", "4"]),
      correctLabel: "B",
      answerDisplayMd: "2",
    }),
    "Aplikasi mendapat 1, kunci Anda 2.",
  ],
  [
    "two_tier",
    (mark) => ({
      ...common,
      type: "two_tier",
      stemMd: `Berapa 2 + 3? ${mark}`,
      options: options(["4", "5", "6", "7"]),
      correctLabel: "B",
      reasonOptions: options(["satu", "dua", "tiga", "empat"]),
      reasonLabel: "C",
      answerDisplayMd: "5",
    }),
    "Aplikasi mendapat 4, kunci Anda 5.",
  ],
  [
    "short_answer",
    (mark) => ({
      ...common,
      type: "short_answer",
      stemMd: `Berapa setengah dari 25? ${mark}`,
      answerDisplayMd: "12,5",
      unit: "",
      accepted: [],
    }),
    "Aplikasi mendapat 999, kunci Anda 12,5.",
  ],
  [
    "essay",
    (mark) => ({
      ...common,
      type: "essay",
      stemMd: `Hitung luasnya. ${mark}`,
      answerDisplayMd: "24",
      keyPoints: ["Rumus luas", "Hasil akhir"],
    }),
    "Aplikasi mendapat 999, kunci Anda 24.",
  ],
  [
    "complex_choice",
    (mark) => ({
      ...common,
      type: "complex_choice",
      variant: "true_false",
      stemMd: `Benar atau salah? ${mark}`,
      statements: [
        { textMd: "2 adalah prima", correct: true },
        { textMd: "4 adalah prima", correct: false },
        { textMd: "5 adalah prima", correct: true },
      ],
    }),
    "Aplikasi menjawab Salah, Benar, Salah; kunci Anda Benar, Salah, Benar.",
  ],
  [
    "matching",
    (mark) => ({
      ...common,
      type: "matching",
      stemMd: `Jodohkan. ${mark}`,
      premises: [
        { textMd: "satu", response: "A" },
        { textMd: "dua", response: "B" },
        { textMd: "tiga", response: "C" },
      ],
      responses: [{ textMd: "1" }, { textMd: "2" }, { textMd: "3" }, { textMd: "4" }],
    }),
    "Aplikasi menjodohkan 1-B, 2-C, 3-A; kunci Anda 1-A, 2-B, 3-C.",
  ],
];

// The day's checks of one teacher are capped, and these are more than that.
beforeEach(async () => {
  await database.db.delete(aiCalls);
  await database.db.delete(jobs);
});

async function checked(content: EditInput) {
  const questionId = crypto.randomUUID();
  const saved = await createOwnQuestion(db(), {
    ownerId: USER_A,
    questionId,
    grade: 8,
    topicId,
    difficulty: "sedang",
    content,
    afterSave: async (tx, target) => {
      await queueOwnCheck(tx, { ...target, now: NOW });
    },
    now: NOW,
  });
  if (!saved.ok) throw new Error(JSON.stringify(saved.error));
  const [job] = await database.db
    .select()
    .from(jobs)
    .where(sql`${jobs.payload}->>'questionId' = ${questionId}`);
  const outcome = await createOwnCheckHandler({
    db: db(),
    gatewayFor: (_budget, version) => scriptedOwnCheckGateway(version, 0),
    now: () => new Date(NOW.getTime() + 60_000),
  })({
    job: { ...job, lockToken: crypto.randomUUID() },
    ownerId: USER_A,
    progress: null,
    correlationId: job.correlationId,
    deadline: NOW.getTime() + 240_000,
  });
  expect(outcome).toEqual({ kind: "done" });
  await database.db.update(jobs).set({ status: "succeeded" }).where(eq(jobs.id, job.id));
  return getOwnCheck(db(), { ownerId: USER_A, questionId, now: NOW });
}

describe.each(TYPES)("the scripted check of a %s", (_type, content, sentence) => {
  it("agrees", async () => {
    expect(await checked(content(""))).toEqual({ state: "agreed" });
  });

  it("disagrees for BEDA and says what it found", async () => {
    expect(await checked(content("BEDA"))).toEqual({ state: "disagreed", sentence });
  });

  it("is unavailable for GAGAL", async () => {
    expect(await checked(content("GAGAL"))).toEqual({ state: "failed" });
  });
});
