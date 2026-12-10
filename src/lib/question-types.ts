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
export const ENABLED_QUESTION_TYPES = ["multiple_choice", "short_answer"] as const;
export type EnabledQuestionType = (typeof ENABLED_QUESTION_TYPES)[number];

/** The option letters of a multiple-choice question. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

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

export const COGNITIVE_LEVELS = ["lots", "mots", "hots"] as const;
export type CognitiveLevel = (typeof COGNITIVE_LEVELS)[number];

/** The isian singkat variant where the student writes the working. */
export const HITUNGAN_VARIANT = "hitungan";
