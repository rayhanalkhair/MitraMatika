// Pilihan ganda beralasan: the answer tier is a pilihan ganda question, the reason tier four more
// options. Each tier is worth half the points (D-053).
import { z } from "zod";
import { ENABLED_QUESTION_TYPES, OPTION_LABELS } from "@/lib/question-types";
import type { OptionLabel } from "@/lib/question-types";
import { arrangeOptions } from "./arrange-options";
import { multipleChoiceType, type McOption } from "./mc";
import {
  checkGeneratedMultipleChoice,
  checkMultipleChoice,
  type StructuralFinding,
} from "./mc-checks";
import type { MultipleChoiceQuestion } from "./mc-schema";
import { twoTierQuestionSchema, type TwoTierQuestion } from "./two-tier-schema";
import type { QuestionTypeDef, StoredVersion } from "./types";

export interface TwoTierReason {
  options: McOption[];
  correctLabel: OptionLabel;
}

/** A two-tier version as stored. A field the stored row does not hold readably is null. */
export interface TwoTierBody {
  type: "two_tier";
  stemMd: string;
  options: McOption[] | null;
  correctLabel: OptionLabel | null;
  reason: TwoTierReason | null;
  answerDisplayMd: string | null;
  answerMachine: string | null;
  explanationMd: string;
  steps: string[] | null;
}

export type ReviewableTwoTierBody = TwoTierBody & {
  options: McOption[];
  correctLabel: OptionLabel;
  reason: TwoTierReason;
  answerDisplayMd: string;
  steps: string[];
};

const complete = (options: McOption[]) =>
  options.length === OPTION_LABELS.length &&
  new Set(options.map((option) => option.label)).size === OPTION_LABELS.length;

export function isReviewableTwoTierBody(
  body: TwoTierBody,
): body is ReviewableTwoTierBody {
  return (
    body.options !== null &&
    complete(body.options) &&
    body.correctLabel !== null &&
    body.reason !== null &&
    complete(body.reason.options) &&
    body.answerDisplayMd !== null &&
    body.steps !== null
  );
}

const label = z.enum(OPTION_LABELS);
const partsSchema = z
  .object({
    reason: z
      .object({
        options: z.array(
          z.object({
            label,
            text_md: z.string(),
            mistake_md: z.string().optional().catch(undefined),
          }),
        ),
        correctLabel: label,
      })
      .nullable()
      .catch(null),
  })
  .catch({ reason: null });

function fromVersion(row: StoredVersion): TwoTierBody {
  const answerTier = multipleChoiceType.fromVersion(row);
  const { reason } = partsSchema.parse(row.parts);
  return {
    ...answerTier,
    type: "two_tier",
    reason: reason && {
      correctLabel: reason.correctLabel,
      options: reason.options.map((o) => ({
        label: o.label,
        textMd: o.text_md,
        ...(o.mistake_md ? { mistakeMd: o.mistake_md } : {}),
      })),
    },
  };
}

// The reason tier seen as a question of its own, so the option rules are written once.
function reasonTier(question: TwoTierQuestion): MultipleChoiceQuestion {
  const { options, correctLabel } = question.reason;
  const key = options.find((o) => o.label === correctLabel)?.text_md ?? "";
  return {
    stem_md: "",
    options,
    correctLabel,
    answer: { display_md: key, machine: key },
    explanation_md: "",
    steps: [],
    verification_claims: [],
    metadata: question.metadata,
  };
}

const checksWith =
  (check: (question: MultipleChoiceQuestion) => StructuralFinding[]) =>
  (question: TwoTierQuestion): StructuralFinding[] => [
    ...check(question),
    ...check(reasonTier(question)).map((finding) => ({
      ...finding,
      message: `Alasan: ${finding.message}`,
    })),
  ];

const texts = (options: { text_md: string; mistake_md?: string }[]) =>
  options.flatMap((o) => [o.text_md, o.mistake_md ?? ""]);

// "Alasan B" or "alasan kedua": the option rules know "pilihan" and "jawaban" only.
const NAMES_A_REASON =
  /\b[Aa]lasan(?:nya)?\s+(?:(?:yang|adalah|benar|tepat)\s+){0,3}(?:\(?[A-D]\)?(?![\p{L}\p{N}])|\([a-d]\)|(?:pertama|kedua|ketiga|keempat|terakhir)\b)/u;

// A letter may be written as math or in bold: $B$, $\text{B}$, **B**.
const plain = (text: string) =>
  text
    .replace(/\\(?:text|mathrm|mathbf|textbf|mathit)\s*\{([^{}]*)\}/g, "$1")
    .replace(/[$*]/g, "");
// Each tier is ordered like the options of a pilihan ganda. A tier whose letters the other one
// names stays as written: the other tier's texts are read with the working for that.
function arrange(question: TwoTierQuestion, seed: number): TwoTierQuestion {
  const named = [
    question.stem_md,
    question.explanation_md,
    ...question.steps,
    ...texts(question.options),
    ...texts(question.reason.options),
  ].some((text) => NAMES_A_REASON.test(plain(text)));
  const reordered = arrangeOptions(
    {
      ...reasonTier(question),
      stem_md: question.stem_md,
      explanation_md: question.explanation_md,
      steps: [...question.steps, ...texts(question.options)],
    },
    seed + 1,
  );
  const reason = named ? question.reason : reordered;
  const answer = arrangeOptions(
    { ...question, steps: [...question.steps, ...texts(question.reason.options)] },
    seed,
  );
  return {
    ...answer,
    steps: question.steps,
    reason: { options: reason.options, correctLabel: reason.correctLabel },
  };
}

function optionTexts(parts: unknown): string[] {
  return partsSchema.parse(parts).reason?.options.map((o) => o.text_md) ?? [];
}

export const twoTierType: QuestionTypeDef<
  "two_tier",
  TwoTierQuestion,
  TwoTierBody,
  StructuralFinding
> = {
  id: "two_tier",
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("two_tier"),
  aiSchema: twoTierQuestionSchema,
  toVersion: (ai) => ({
    ...multipleChoiceType.toVersion(ai),
    parts: {
      reason: {
        // A note on the key would call the right reason a mistake.
        options: ai.reason.options.map(({ mistake_md, ...option }) =>
          mistake_md && option.label !== ai.reason.correctLabel
            ? { ...option, mistake_md }
            : option,
        ),
        correctLabel: ai.reason.correctLabel,
      },
    },
  }),
  fromVersion,
  structuralChecks: checksWith(checkGeneratedMultipleChoice),
  contentChecks: checksWith(checkMultipleChoice),
  claimKinds: multipleChoiceType.claimKinds,
  uncheckedPart:
    "Alasan hanya dinilai penyelesai AI, tidak diperiksa mesin. Periksa sendiri.",
  arrangeOptions: arrange,
  keyParts: (body, points) => [
    { answerMd: body.correctLabel ?? "", points: points / 2 },
    { answerMd: body.reason?.correctLabel ?? "", points: points / 2 },
  ],
  searchText: (version) => [
    ...multipleChoiceType.searchText(version).slice(0, -1),
    ...optionTexts(version.parts),
    version.explanationMd,
  ],
  // Not measured. Two sets of options with their notes are about one and a half times the output
  // of a pilihan ganda; by the same sum as TOKENS_PER_QUESTION this is about 2K.
  tokensPerQuestion: 2_000,
  outputTokensPerQuestion: 1_100,
};
