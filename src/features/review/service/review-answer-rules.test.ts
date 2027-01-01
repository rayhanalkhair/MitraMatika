// What the review page is told about the answer rule of a stored version.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  persistDrafts,
  seedCurriculum,
  seedGenerationRequest,
  type AnyDb,
} from "@/features/generation";
import {
  essayQuestionSchema,
  shortAnswerQuestionSchema,
} from "@/features/question-types";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { AnswerRules } from "@/lib/answer-rules";
import { getRequestReview } from "./review";

let database: TestDatabase;
const NOW = new Date("2027-01-01T03:00:00.000Z");
const db = () => database.db as unknown as AnyDb;

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});

const RULE: AnswerRules = { exactness: { kind: "round", places: 2 }, unit: "required" };
const UNREADABLE = { exactness: "near" } as unknown as AnswerRules;

const common = {
  explanation_md: "Bagi.",
  steps: ["Bagi."],
  verification_claims: [{ type: "numeric_eval", expression: "22/3", expected: "22/3" }],
  metadata: { difficulty: "sedang" },
};
const answer = { display_md: "7,33", machine: "22/3", unit: "cm" };
const SHORT = shortAnswerQuestionSchema.parse({
  ...common,
  stem_md: "Berapa panjangnya?",
  answer,
});
const ESSAY = essayQuestionSchema.parse({
  ...common,
  stem_md: "Jelaskan panjangnya.",
  answer,
  key_points: ["Membagi.", "Menyimpulkan."],
});

describe("getRequestReview with answer rules", () => {
  let curriculum: Awaited<ReturnType<typeof seedCurriculum>>;
  beforeAll(async () => {
    curriculum = await seedCurriculum(database.db);
  });

  it.each([
    ["short_answer", SHORT],
    ["essay", ESSAY],
  ] as const)(
    "carries the rule and unit of a %s, and no rule when there is none to read",
    async (type, draft) => {
      const { requestId } = await seedGenerationRequest(database.db, {
        ownerId: USER_A,
        quantity: 3,
        ...curriculum,
      });
      const { questionIds } = await database.db.transaction((tx) =>
        persistDrafts(tx as unknown as AnyDb, {
          ownerId: USER_A,
          requestId,
          topicId: curriculum.topicId,
          sourceRef: curriculum.sourceRef,
          grade: 8,
          difficulty: "sedang",
          run: {
            provider: "groq",
            model: "m",
            promptVersion: "p@1",
            curriculumVersionId: curriculum.versionId,
            usage: { inputTokens: 1, outputTokens: 1 },
            latencyMs: 1,
          },
          type,
          questions: [draft, draft, draft],
          answerRules: [RULE, null, UNREADABLE],
          now: NOW,
        }),
      );

      const review = await getRequestReview(db(), { ownerId: USER_A, requestId });
      const [ruled, none, unreadable] = questionIds.map((id) =>
        review!.questions.find((question) => question.questionId === id),
      );

      expect(ruled).toMatchObject({ type, answerRules: RULE, unit: "cm" });
      expect(none).toBeDefined();
      expect(none).not.toHaveProperty("answerRules");
      expect(unreadable).toBeDefined();
      expect(unreadable).not.toHaveProperty("answerRules");
    },
  );
});
