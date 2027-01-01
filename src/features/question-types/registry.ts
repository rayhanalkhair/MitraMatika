import { complexChoiceType, type ComplexChoiceBody } from "./complex-choice";
import { essayType, type EssayBody } from "./essay";
import {
  figureFindings,
  figureOf,
  missingFigureFindings,
  type AiFigure,
} from "./figure-field";
import type { AnswerRules } from "@/lib/answer-rules";
import type { QuestionType } from "@/lib/question-types";
import type { EssayQuestion } from "./essay-schema";
import type { ComplexChoiceQuestion } from "./complex-choice-schema";
import { matchingType, type MatchingBody } from "./matching";
import type { MatchingQuestion } from "./matching-schema";
import { multipleChoiceType, type McBody } from "./mc";
import { shortAnswerType, type ShortAnswerBody } from "./short-answer";
import type { StructuralFinding } from "./mc-checks";
import type { MultipleChoiceQuestion } from "./mc-schema";
import type { ShortAnswerQuestion } from "./short-answer-schema";
import { twoTierType, type TwoTierBody } from "./two-tier";
import type { TwoTierQuestion } from "./two-tier-schema";
import type { QuestionTypeDef, StoredVersion } from "./types";

// A figure is not part of a type: every type may carry one, checked and stored the same way.
function withFigure<
  Id extends QuestionType,
  Ai extends { stem_md: string; figure?: AiFigure },
  Body extends { type: Id },
  Finding,
>(def: QuestionTypeDef<Id, Ai, Body, Finding>) {
  return {
    ...def,
    structuralChecks: (
      ai: Ai,
      { inSet, rules }: { inSet?: boolean; rules?: AnswerRules | null } = {},
    ) => [
      ...def.structuralChecks(ai, { rules }),
      ...figureFindings(ai),
      // A set's stimulus may hold the picture its question points at.
      ...(inSet ? [] : missingFigureFindings(ai)),
    ],
    toVersion: (ai: Ai) => ({ ...def.toVersion(ai), figure: figureOf(ai) }),
  };
}

/**
 * One entry per built type. A new entry widens BuiltQuestionType, so every `switch` on the type
 * with a `never` default fails the type check until the new type is wired there.
 */
export const questionTypes = {
  multiple_choice: withFigure(multipleChoiceType),
  short_answer: withFigure(shortAnswerType),
  complex_choice: withFigure(complexChoiceType),
  essay: withFigure(essayType),
  matching: withFigure(matchingType),
  two_tier: withFigure(twoTierType),
} as const;

export type BuiltQuestionType = keyof typeof questionTypes;

/** One generated question of any built type. */
export type GeneratedQuestion =
  | MultipleChoiceQuestion
  | ShortAnswerQuestion
  | ComplexChoiceQuestion
  | EssayQuestion
  | MatchingQuestion
  | TwoTierQuestion;

/**
 * An entry seen as "some built type", for code that handles whichever type it was given. Only ever
 * pass it the AI output or the body of that same type.
 */
export function typeDef(type: BuiltQuestionType) {
  return questionTypes[type] as unknown as QuestionTypeDef<
    BuiltQuestionType,
    GeneratedQuestion,
    QuestionBody,
    StructuralFinding
  >;
}

export function builtQuestionType(type: string): BuiltQuestionType | null {
  return Object.hasOwn(questionTypes, type) ? (type as BuiltQuestionType) : null;
}

/** The typed body of a stored version, one member per built type. */
export type QuestionBody =
  McBody | ShortAnswerBody | ComplexChoiceBody | EssayBody | MatchingBody | TwoTierBody;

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
