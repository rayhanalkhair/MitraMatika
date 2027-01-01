// A teacher's default answer rule fitted to one question of a written type.
import type { AnswerRules } from "@/lib/answer-rules";
import type { EssayQuestion } from "./essay-schema";
import { piContext } from "./pi-context";
import type { BuiltQuestionType, GeneratedQuestion } from "./registry";
import type { ShortAnswerQuestion } from "./short-answer-schema";
import { fitAnswerRules } from "./short-answer-value";

/** Null for a type that has no rule. `typed`: a teacher wrote the answer. */
export function fitQuestionRules(
  type: BuiltQuestionType,
  question: GeneratedQuestion,
  defaults: AnswerRules,
  { stimulusMd, typed }: { stimulusMd?: string; typed?: boolean },
): AnswerRules | null {
  if (type !== "short_answer" && type !== "essay") return null;
  const { stem_md, answer } = question as ShortAnswerQuestion | EssayQuestion;
  return fitAnswerRules(
    defaults,
    {
      // An uraian's answer is a whole worked answer: only its value counts.
      written: type === "essay" ? null : answer.display_md,
      value: answer.machine,
      unit: answer.unit,
      texts: [stem_md, stimulusMd],
      typed,
    },
    piContext(question, stimulusMd),
  );
}
