import "server-only";
import { readAnswerDefaults } from "@/lib/answer-defaults";
import { DEFAULT_ANSWER_RULES, type AnswerRules } from "@/lib/answer-rules";
import { runAsUser } from "@/lib/db/client";
import type { BuiltQuestionType } from "@/features/question-types";
import type { AnyDb } from "./persist";

/**
 * The owner's default rules, for a job to read before its model call. Only the written types
 * have a rule, so nothing is read for the others.
 */
export async function answerDefaultsFor(
  db: AnyDb,
  ownerId: string,
  type: BuiltQuestionType,
): Promise<AnswerRules> {
  if (type !== "short_answer" && type !== "essay") return DEFAULT_ANSWER_RULES;
  return runAsUser(db, ownerId, (tx) => readAnswerDefaults(tx, ownerId));
}
