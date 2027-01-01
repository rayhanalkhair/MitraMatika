// The answer rule of the pinned version reaches the rows of the assessment builder.
import { eq } from "drizzle-orm";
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
import { runAsUser } from "@/lib/db/client";
import { questions } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "@/lib/db/test-harness";
import type { AnswerRules } from "@/lib/answer-rules";
import { ASSESSMENT_INPUT } from "../test-support";
import { createAssessment, getAssessmentEditor, type AssessmentDb } from "./assessments";
import { addItems } from "./items";

let database: TestDatabase;
const NOW = new Date("2027-01-01T03:00:00.000Z");

beforeAll(async () => {
  database = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await database.client.close();
});

const RULE: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };

const common = {
  explanation_md: "Jumlahkan.",
  steps: ["Jumlahkan."],
  verification_claims: [{ type: "numeric_eval", expression: "4+4", expected: "8" }],
  metadata: { difficulty: "sedang" },
};

describe("editor items with answer rules", () => {
  it("carry the rule and unit of an isian singkat and an uraian that have one", async () => {
    const curriculum = await seedCurriculum(database.db);
    const { requestId } = await seedGenerationRequest(database.db, {
      ownerId: USER_A,
      quantity: 2,
      ...curriculum,
    });
    const short = shortAnswerQuestionSchema.parse({
      ...common,
      stem_md: "Berapa panjangnya?",
      answer: { display_md: "8", machine: "8", unit: "cm" },
    });
    const essay = essayQuestionSchema.parse({
      ...common,
      stem_md: "Jelaskan panjangnya.",
      answer: { display_md: "Panjangnya 8.", machine: "8" },
      key_points: ["Menjumlahkan.", "Menyimpulkan."],
    });
    const persist = (
      type: "short_answer" | "essay",
      drafts: (typeof short | typeof essay)[],
      answerRules: (AnswerRules | null)[],
    ) =>
      database.db.transaction((tx) =>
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
          questions: drafts,
          answerRules,
          now: NOW,
        }),
      );
    const ids = [
      ...(await persist("short_answer", [short, short], [RULE, null])).questionIds,
      ...(await persist("essay", [essay], [RULE])).questionIds,
    ];
    for (const id of ids) {
      const [question] = await database.db
        .select()
        .from(questions)
        .where(eq(questions.id, id));
      await database.db
        .update(questions)
        .set({
          status: "approved",
          approvedVersionId: question.currentVersionId,
          approvedAt: NOW,
          bankedAt: NOW,
        })
        .where(eq(questions.id, id));
    }

    const items = await runAsUser(
      database.db as unknown as AssessmentDb,
      USER_A,
      async (raw) => {
        const tx = raw as unknown as AssessmentDb;
        const made = await createAssessment(tx, {
          ownerId: USER_A,
          input: ASSESSMENT_INPUT,
        });
        if (!made.ok) throw new Error(made.error);
        const added = await addItems(tx, {
          ownerId: USER_A,
          assessmentId: made.data.id,
          sectionId: made.data.sectionId,
          questionIds: ids,
        });
        if (!added.ok) throw new Error(JSON.stringify(added.error));
        const editor = await getAssessmentEditor(tx, {
          ownerId: USER_A,
          assessmentId: made.data.id,
        });
        return editor!.sections.flatMap((section) => section.items);
      },
    );

    const of = (id: string) => items.find((item) => item.questionId === id);
    expect(of(ids[0])?.answerRule).toEqual({ rules: RULE, unit: "cm" });
    expect(of(ids[1])).toBeDefined();
    expect(of(ids[1])).not.toHaveProperty("answerRule");
    expect(of(ids[2])?.answerRule).toEqual({ rules: RULE, unit: null });
  });
});
