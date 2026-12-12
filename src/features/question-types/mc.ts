// Pilihan ganda: four options A-D, one correct.
import { z } from "zod";
import {
  ENABLED_QUESTION_TYPES,
  OPTION_LABELS,
  type OptionLabel,
} from "@/lib/question-types";
import {
  checkGeneratedMultipleChoice,
  checkMultipleChoice,
  type StructuralFinding,
} from "./mc-checks";
import { multipleChoiceQuestionSchema, type MultipleChoiceQuestion } from "./mc-schema";
import { arrangeOptions } from "./arrange-options";
import type { QuestionTypeDef, StoredVersion } from "./types";

export interface McOption {
  label: OptionLabel;
  textMd: string;
  /** On a wrong option: the typical mistake that leads to it. Rows written before it have none. */
  mistakeMd?: string;
}

/** A multiple-choice version as stored. A field the stored row does not hold readably is null. */
export interface McBody {
  type: "multiple_choice";
  stemMd: string;
  options: McOption[] | null;
  correctLabel: OptionLabel | null;
  answerDisplayMd: string | null;
  answerMachine: string | null;
  explanationMd: string;
  steps: string[] | null;
}

/** Complete enough to be shown to the teacher for review. */
export type ReviewableMcBody = McBody & {
  options: McOption[];
  correctLabel: OptionLabel;
  answerDisplayMd: string;
  steps: string[];
};

export function isReviewableMcBody(body: McBody): body is ReviewableMcBody {
  return (
    body.options?.length === OPTION_LABELS.length &&
    new Set(body.options.map((option) => option.label)).size === OPTION_LABELS.length &&
    body.correctLabel !== null &&
    body.answerDisplayMd !== null &&
    body.steps !== null
  );
}

const label = z.enum(OPTION_LABELS);
const optionsSchema = z.array(
  z.object({
    label,
    text_md: z.string(),
    mistake_md: z.string().optional().catch(undefined),
  }),
);
const answerSchema = z
  .object({
    display_md: z.string().nullable().catch(null),
    machine: z.string().nullable().catch(null),
    correctLabel: label.nullable().catch(null),
  })
  .catch({ display_md: null, machine: null, correctLabel: null });
const stepsSchema = z.array(z.string());

function fromVersion(row: StoredVersion): McBody {
  const options = optionsSchema.safeParse(row.options);
  const answer = answerSchema.parse(row.answer);
  const steps = stepsSchema.safeParse(row.steps);
  return {
    type: "multiple_choice",
    stemMd: row.stemMd,
    options: options.success
      ? options.data.map((o) => ({
          label: o.label,
          textMd: o.text_md,
          ...(o.mistake_md ? { mistakeMd: o.mistake_md } : {}),
        }))
      : null,
    correctLabel: answer.correctLabel,
    answerDisplayMd: answer.display_md,
    answerMachine: answer.machine,
    explanationMd: row.explanationMd,
    steps: steps.success ? steps.data : null,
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
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("multiple_choice"),
  aiSchema: multipleChoiceQuestionSchema,
  toVersion: (ai) => ({
    stemMd: ai.stem_md,
    // A note on the key would call the right answer a mistake.
    options: ai.options.map(({ mistake_md, ...option }) =>
      mistake_md && option.label !== ai.correctLabel ? { ...option, mistake_md } : option,
    ),
    answer: { ...ai.answer, correctLabel: ai.correctLabel },
    explanationMd: ai.explanation_md,
    steps: ai.steps,
    parts: null,
    verificationClaims: ai.verification_claims,
  }),
  fromVersion,
  structuralChecks: checkGeneratedMultipleChoice,
  contentChecks: checkMultipleChoice,
  claimKinds: [
    "numeric_eval",
    "expression_equivalent",
    "equation_solution",
    "choice_matches_answer",
  ],
  arrangeOptions,
  keyParts: (body, points) => [{ answerMd: body.correctLabel ?? "", points }],
  searchText: (version) => [
    version.stemMd,
    ...optionTexts(version.options),
    version.explanationMd,
  ],
  tokensPerQuestion: 1_600,
  outputTokensPerQuestion: 700,
};
