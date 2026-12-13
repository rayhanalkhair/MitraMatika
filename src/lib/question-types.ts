// The stored values of questions.type and questions.cognitive_level, shared by the table checks
// and by @/features/question-types (which holds what each built type does).

export const QUESTION_TYPES = [
  "multiple_choice",
  "short_answer",
  "complex_choice",
  "essay",
  "matching",
  "two_tier",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** The types that may be requested, filtered or shown. Light, so client code can read it. */
export const ENABLED_QUESTION_TYPES = [
  "multiple_choice",
  "short_answer",
  "complex_choice",
  "essay",
  "matching",
  "two_tier",
] as const;
export type EnabledQuestionType = (typeof ENABLED_QUESTION_TYPES)[number];

/**
 * A stimulus set holds 3 questions of one type, up to as many as the per-minute model budget can
 * write in one call (plan-batches.ts `setCapacity`).
 */
export const MIN_SET_SIZE = 3;
export const MAX_SET_SIZE: Record<EnabledQuestionType, number> = {
  multiple_choice: 5,
  short_answer: 5,
  complex_choice: 4,
  essay: 3,
  matching: 3,
  two_tier: 3,
};

/** Whether a composition row holds a number of questions it may. */
export function isCompositionRowSize(row: {
  type: EnabledQuestionType;
  count: number;
  stimulusSet?: boolean;
}): boolean {
  if (!Number.isInteger(row.count) || row.count < 1) return false;
  if (row.stimulusSet !== true) return true;
  return row.count >= MIN_SET_SIZE && row.count <= MAX_SET_SIZE[row.type];
}

/** The option letters of a multiple-choice question. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

/** The bounds of an uraian (D-010), shared by the checks and the editor. */
export const ESSAY_LIMITS = {
  answer: 2_000,
  keyPoint: 300,
  minKeyPoints: 2,
  maxKeyPoints: 5,
} as const;

/** The PG kompleks variants: choose every right option, Benar/Salah, Sesuai/Tidak sesuai. */
export const COMPLEX_VARIANTS = ["multi_select", "true_false", "agree"] as const;
export type ComplexVariant = (typeof COMPLEX_VARIANTS)[number];

/** A multi_select lists lettered options, the others numbered statements. */
export function statementLabel(variant: ComplexVariant, index: number): string {
  return variant === "multi_select" ? String.fromCharCode(65 + index) : String(index + 1);
}

/** What the key calls a statement that is right or wrong. */
export function statementWord(variant: ComplexVariant, correct: boolean): string {
  if (variant === "agree") return correct ? "Sesuai" : "Tidak sesuai";
  return correct ? "Benar" : "Salah";
}

const joinLabels = (labels: string[]) =>
  labels.length > 1
    ? `${labels.slice(0, -1).join(", ")} dan ${labels.at(-1) ?? ""}`
    : labels.join("");

/** The answer of a PG kompleks, worked out from which statements are right. */
export function complexAnswer(
  variant: ComplexVariant,
  correct: readonly boolean[],
): { display_md: string; machine: string } {
  if (variant === "multi_select") {
    const labels = correct.flatMap((right, i) =>
      right ? [statementLabel(variant, i)] : [],
    );
    return { display_md: joinLabels(labels), machine: labels.join(",") };
  }
  const words = correct.map((right) => statementWord(variant, right));
  return {
    display_md: words
      .map((word, i) => `(${statementLabel(variant, i)}) ${word}`)
      .join(", "),
    machine: words.join(",").toLowerCase(),
  };
}

/** The bounds of a menjodohkan: its premises, and the responses left over. */
export const MATCHING_LIMITS = {
  minPremises: 3,
  maxPremises: 6,
  minExtras: 1,
  maxExtras: 2,
} as const;

/** A response's letter. */
export const responseLabel = (index: number): string => String.fromCharCode(65 + index);

/** The key of a menjodohkan: the letter of each numbered premise, in order. */
export function matchingAnswer(letters: readonly string[]): {
  display_md: string;
  machine: string;
} {
  return {
    display_md: letters.map((letter, i) => `(${String(i + 1)}) ${letter}`).join(", "),
    machine: letters.join(","),
  };
}

export const COGNITIVE_LEVELS = ["lots", "mots", "hots"] as const;
export type CognitiveLevel = (typeof COGNITIVE_LEVELS)[number];

/** The isian singkat variant where the student writes the working. */
export const HITUNGAN_VARIANT = "hitungan";

/**
 * The composition rows of a request beside multiple choice, which takes what is left of the total.
 * `key` is the form field, `kind` the row's label, `param` its name in a Buat Soal link.
 */
export const ANSWER_ROWS = [
  { key: "shortAnswer", kind: "short_answer", type: "short_answer", param: "isian" },
  {
    key: "hitungan",
    kind: "hitungan",
    type: "short_answer",
    variant: HITUNGAN_VARIANT,
    param: "hitungan",
  },
  {
    key: "multiSelect",
    kind: "multi_select",
    type: "complex_choice",
    variant: "multi_select",
    param: "pgk",
  },
  {
    key: "trueFalse",
    kind: "true_false",
    type: "complex_choice",
    variant: "true_false",
    param: "bs",
  },
  {
    key: "agree",
    kind: "agree",
    type: "complex_choice",
    variant: "agree",
    param: "sesuai",
  },
  { key: "essay", kind: "essay", type: "essay", param: "uraian" },
  { key: "matching", kind: "matching", type: "matching", param: "jodoh" },
  { key: "twoTier", kind: "two_tier", type: "two_tier", param: "beralasan" },
] as const;

export type AnswerRowKey = (typeof ANSWER_ROWS)[number]["key"];
export type AnswerRowKind = (typeof ANSWER_ROWS)[number]["kind"];
/** How many questions each of those rows asks for; a row left out asks for none. */
export type AnswerRows = Partial<Record<AnswerRowKey, number>>;

/** The row a question of this type and variant belongs to; null for multiple choice. */
export function answerRowOf(type: unknown, variant: unknown): AnswerRowKey | null {
  const rows = ANSWER_ROWS.filter((row) => row.type === type);
  const named = rows.find((row) => "variant" in row && row.variant === variant);
  if (named) return named.key;
  if (type === "short_answer") return "shortAnswer";
  if (type === "complex_choice") return "trueFalse";
  return rows.at(0)?.key ?? null;
}

/** What a row of the composition counts: multiple choice, or one of the other rows. */
export type CompositionKind = "multiple_choice" | AnswerRowKind;

export const COMPOSITION_KINDS: readonly CompositionKind[] = [
  "multiple_choice",
  ...ANSWER_ROWS.map((row) => row.kind),
];

/** The type and variant a kind stands for; null for anything else. */
export function compositionKindOf(
  kind: string,
): { type: EnabledQuestionType; variant?: string } | null {
  if (kind === "multiple_choice") return { type: kind };
  const row = ANSWER_ROWS.find((candidate) => candidate.kind === kind);
  if (!row) return null;
  return { type: row.type, ...("variant" in row ? { variant: row.variant } : {}) };
}
