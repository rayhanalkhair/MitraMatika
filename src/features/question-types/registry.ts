import { multipleChoiceType } from "./mc";

/**
 * One entry per built type. A new entry widens BuiltQuestionType, so every `switch` on the type
 * with a `never` default fails the type check until the new type is wired there.
 */
export const questionTypes = {
  multiple_choice: multipleChoiceType,
} as const;

export type BuiltQuestionType = keyof typeof questionTypes;

export function builtQuestionType(type: string): BuiltQuestionType | null {
  return Object.hasOwn(questionTypes, type) ? (type as BuiltQuestionType) : null;
}

export const ENABLED_QUESTION_TYPES: readonly BuiltQuestionType[] = Object.values(
  questionTypes,
)
  .filter((def) => def.enabled)
  .map((def) => def.id);
