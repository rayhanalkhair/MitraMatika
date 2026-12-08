// Pilihan ganda: four options A-D, one correct.
import { z } from "zod";
import { checkMultipleChoice, type StructuralFinding } from "./mc-checks";
import { multipleChoiceQuestionSchema, type MultipleChoiceQuestion } from "./mc-schema";
import { shuffleQuestionOptions } from "./mc-shuffle";
import type { QuestionTypeDef, StoredVersion } from "./types";

export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

export interface McOption {
  label: OptionLabel;
  textMd: string;
}

/** A multiple-choice version as stored. */
export interface McBody {
  type: "multiple_choice";
  stemMd: string;
  options: McOption[];
  correctLabel: OptionLabel;
  answerDisplayMd: string;
  answerMachine: string;
  explanationMd: string;
  steps: string[];
}

const label = z.enum(OPTION_LABELS);
const storedSchema = z.object({
  options: z.array(z.object({ label, text_md: z.string() })),
  answer: z.object({ display_md: z.string(), machine: z.string(), correctLabel: label }),
  steps: z.array(z.string()),
});

function fromVersion(row: StoredVersion): McBody {
  const parsed = storedSchema.parse(row);
  return {
    type: "multiple_choice",
    stemMd: row.stemMd,
    options: parsed.options.map((o) => ({ label: o.label, textMd: o.text_md })),
    correctLabel: parsed.answer.correctLabel,
    answerDisplayMd: parsed.answer.display_md,
    answerMachine: parsed.answer.machine,
    explanationMd: row.explanationMd,
    steps: parsed.steps,
  };
}

function optionTexts(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return options.flatMap((option: unknown) => {
    const text = (option as { text_md?: unknown } | null)?.text_md;
    return typeof text === "string" ? [text] : [];
  });
}

export const multipleChoiceType: QuestionTypeDef<
  "multiple_choice",
  MultipleChoiceQuestion,
  McBody,
  StructuralFinding
> = {
  id: "multiple_choice",
  enabled: true,
  aiSchema: multipleChoiceQuestionSchema,
  toVersion: (ai) => ({
    stemMd: ai.stem_md,
    options: ai.options,
    answer: { ...ai.answer, correctLabel: ai.correctLabel },
    explanationMd: ai.explanation_md,
    steps: ai.steps,
    parts: null,
    verificationClaims: ai.verification_claims,
  }),
  fromVersion,
  structuralChecks: checkMultipleChoice,
  claimKinds: [
    "numeric_eval",
    "expression_equivalent",
    "equation_solution",
    "choice_matches_answer",
  ],
  arrangeOptions: shuffleQuestionOptions,
  keyParts: (body, points) => [{ answerMd: body.correctLabel, points }],
  searchText: (version) => [
    version.stemMd,
    ...optionTexts(version.options),
    version.explanationMd,
  ],
  tokensPerQuestion: 1_600,
};
