// The layout model of a PG kompleks item: lettered options to choose from on a multi_select, a
// tick table of statements otherwise, and the verdict of each on the key and the solutions.
import {
  complexAnswer,
  statementLabel,
  statementWord,
  type ComplexVariant,
} from "@/lib/question-types";

/** The content of one pinned PG kompleks version. */
export interface ComplexChoiceExportVersion {
  type: "complex_choice";
  stemMd: string;
  variant: ComplexVariant;
  statements: { textMd: string; correct: boolean }[];
  steps: string[];
  explanationMd: string;
}

export interface ComplexChoiceLayout {
  type: "complex_choice";
  variant: ComplexVariant;
  statements: { label: string; textMd: string; verdict: string }[];
  /** The headings of the tick columns; none on a multi_select. */
  tickColumns: string[];
  /** The answer as the key prints it. */
  answerMd: string;
}

/** An item of the document model with this layout. */
export type ComplexChoiceItem = ComplexChoiceLayout & { number: number };

/** Printed above the options of a multi_select. */
export const CHOOSE_ALL = "Pilih semua jawaban yang benar.";
/** The heading of the statement column. */
export const STATEMENT_HEADING = "Pernyataan";

export function complexChoiceLayout(
  version: ComplexChoiceExportVersion,
): ComplexChoiceLayout {
  const { variant, statements } = version;
  return {
    type: version.type,
    variant,
    statements: statements.map((s, i) => ({
      label: statementLabel(variant, i),
      textMd: s.textMd,
      verdict: statementWord(variant, s.correct),
    })),
    tickColumns:
      variant === "multi_select"
        ? []
        : [statementWord(variant, true), statementWord(variant, false)],
    answerMd: complexAnswer(
      variant,
      statements.map((s) => s.correct),
    ).display_md,
  };
}

/** What the key says each statement is worth (partial credit, D-053): an equal share. */
export function complexChoiceShare(item: ComplexChoiceLayout, points: number): string {
  const share = Math.round((points / item.statements.length) * 100) / 100;
  const unit = item.variant === "multi_select" ? "pilihan" : "pernyataan";
  return `${String(share).replace(".", ",")} poin per ${unit}`;
}

/** The Markdown the paper prints under the stem. */
export const complexChoiceBodyMarkdown = (item: ComplexChoiceLayout): string[] =>
  item.statements.map((statement) => statement.textMd);

/**
 * The solutions print no paper body, so each statement is listed again with its verdict (after the
 * letters on a multi_select).
 */
export function complexChoiceSolution(item: ComplexChoiceLayout): string {
  const mark = (label: string) =>
    item.variant === "multi_select" ? `${label}.` : `(${label})`;
  // The verdict follows the statement: its own full stop would print as ".:".
  const lines = item.statements.map(
    (s) => `${mark(s.label)} ${s.textMd.replace(/\.\s*$/, "")}: ${s.verdict}`,
  );
  const letters = item.variant === "multi_select" ? [item.answerMd] : [];
  return [...letters, ...lines].join("\n");
}
