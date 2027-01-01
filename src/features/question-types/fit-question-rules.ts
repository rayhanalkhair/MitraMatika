// A teacher's default answer rule fitted to one question of a written type.
import type { AnswerRules } from "@/lib/answer-rules";
import type { EssayQuestion } from "./essay-schema";
import { piContext } from "./pi-context";
import type { BuiltQuestionType, GeneratedQuestion } from "./registry";
import type { ShortAnswerQuestion } from "./short-answer-schema";
import {
  compareValues,
  fitAnswerRules,
  isEvaluable,
  withinRules,
} from "./short-answer-value";

/** Null for a type that has no rule. `typed`: a teacher wrote the answer. */
export function fitQuestionRules(
  type: BuiltQuestionType,
  question: GeneratedQuestion,
  defaults: AnswerRules,
  { stimulusMd, typed }: { stimulusMd?: string; typed?: boolean },
): AnswerRules | null {
  if (type !== "short_answer" && type !== "essay") return null;
  const { stem_md, answer } = question as ShortAnswerQuestion | EssayQuestion;
  // An uraian's answer is a whole worked answer: only its value counts. A typed one has none
  // beside it, unless the answer is a plain value itself.
  const worked = type === "essay" && !(typed && isEvaluable(answer.machine));
  return fitAnswerRules(
    defaults,
    {
      written: worked ? null : answer.display_md,
      value: worked && typed ? null : answer.machine,
      unit: answer.unit,
      texts: [stem_md, stimulusMd],
      typed,
    },
    piContext(question, stimulusMd),
  );
}

/**
 * A question fresh from the AI with its rule. Under rounding, an accepted form that has the right
 * value unrounded is dropped: an extra way of writing is not worth paying for a question again.
 */
export function fitNewQuestion(
  type: BuiltQuestionType,
  question: GeneratedQuestion,
  defaults: AnswerRules,
  stimulusMd?: string,
): { question: GeneratedQuestion; rules: AnswerRules | null } {
  const rules = fitQuestionRules(type, question, defaults, { stimulusMd });
  if (type !== "short_answer" || rules?.exactness.kind !== "round") {
    return { question, rules };
  }
  const { accepted, answer } = question as ShortAnswerQuestion;
  const against = { b: "machine", unit: answer.unit } as const;
  const kept = accepted.filter(
    (form) =>
      withinRules(form, answer.machine, rules, against) !== "different" ||
      // A wrong value stays, so that the question is refused for it.
      compareValues(form, answer.machine, against) === "different",
  );
  return { question: { ...question, accepted: kept }, rules };
}
