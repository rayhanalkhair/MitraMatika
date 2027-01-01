import type { z } from "zod";
import type { FigureSpec } from "@/features/figures/spec";
import type { AnswerRules } from "@/lib/answer-rules";
import type { QuestionType } from "@/lib/question-types";

/** The content columns of a stored question version, as the database returns them (jsonb unknown). */
export interface StoredVersion {
  stemMd: string;
  options: unknown;
  answer: unknown;
  explanationMd: string;
  steps: unknown;
  parts?: unknown;
}

/** The content columns written for a new version of an AI answer. */
export interface VersionColumns extends StoredVersion {
  verificationClaims: unknown;
  /** The question's figure spec; set by the registry for every type. */
  figure?: FigureSpec | null;
}

/** One scored part of the answer key. A type with partial credit returns several (D-053). */
export interface KeyPart {
  answerMd: string;
  points: number;
}

export interface QuestionTypeDef<
  Id extends QuestionType,
  Ai,
  Body extends { type: Id },
  Finding,
> {
  /** Stored in questions.type. */
  id: Id;
  /** Only enabled types may be requested, filtered or shown. */
  enabled: boolean;
  /** One generated question of this type. */
  aiSchema: z.ZodType<Ai>;
  toVersion: (ai: Ai) => VersionColumns;
  fromVersion: (row: StoredVersion) => Body;
  /** What a generated question must pass before it is saved. `inSet`: it shares a stimulus. */
  structuralChecks: (
    ai: Ai,
    options?: { inSet?: boolean; rules?: AnswerRules | null },
  ) => Finding[];
  /** What any content must pass, a teacher's edit included. */
  contentChecks: (ai: Ai, options?: { rules?: AnswerRules | null }) => Finding[];
  /** The verification claim kinds that apply. */
  claimKinds: readonly string[];
  /**
   * Set on a type with a part no machine check covers: the line the check details give for it.
   * Such a question is never shown as passed.
   */
  uncheckedPart?: string;
  /** Reorders the options before the first save (versions are immutable afterwards). */
  arrangeOptions: (ai: Ai, seed: number) => Ai;
  keyParts: (body: Body, points: number) => KeyPart[];
  /** The texts of a version that the bank search covers. Never refuses a stored row. */
  searchText: (version: StoredVersion) => string[];
  /** The quota estimate for one question (prompt, reasoning and checks). */
  tokensPerQuestion: number;
  /** The output reserved for one question of a call; the provider is capped at three times it. */
  outputTokensPerQuestion: number;
}
