import { multipleChoiceType, type McBody } from "./mc";
import type { StoredVersion } from "./types";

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

/** The typed body of a stored version, one member per built type. */
export type QuestionBody = McBody;

/** Null for a stored type that is not built: such a row is skipped, never read as another type. */
export function readStoredBody(
  type: string,
  version: StoredVersion,
): QuestionBody | null {
  const built = builtQuestionType(type);
  return built === null ? null : questionTypes[built].fromVersion(version);
}

/** What the bank search reads of a version. A type that is not built keeps its prose only. */
export function versionSearchTexts(type: string, version: StoredVersion): string[] {
  const built = builtQuestionType(type);
  return built === null
    ? [version.stemMd, version.explanationMd]
    : questionTypes[built].searchText(version);
}

export const ENABLED_QUESTION_TYPES: readonly BuiltQuestionType[] = Object.values(
  questionTypes,
)
  .filter((def) => def.enabled)
  .map((def) => def.id);
