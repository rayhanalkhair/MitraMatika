// The layout model of a pilihan ganda item, read by the paper, the key and the solutions of all
// three renderers.
import type { OptionLabel } from "@/lib/question-types";
import { optionColumns, type OptionColumns } from "../columns";

/** The content of one pinned pilihan ganda version. */
export interface McExportVersion {
  type: "multiple_choice";
  stemMd: string;
  options: { label: OptionLabel; textMd: string }[];
  correctLabel: OptionLabel | null;
  steps: string[];
  explanationMd: string;
}

export interface McLayout {
  type: "multiple_choice";
  options?: McExportVersion["options"];
  columns: OptionColumns;
  /** The correct answer as the key prints it (the option letter). */
  answerMd: string;
}

/** An item of the document model with this layout. */
export type McItem = McLayout & { number: number };

export function mcLayout(version: McExportVersion): McLayout {
  return {
    type: version.type,
    ...(version.options.length > 0 ? { options: version.options } : {}),
    columns: optionColumns(version.options.map((option) => option.textMd)),
    answerMd: version.correctLabel ?? "",
  };
}

/** The correct option: the solutions print its text after the letter. */
export const mcCorrectOption = (item: McLayout) =>
  item.options?.find((option) => option.label === item.answerMd);

/** The Markdown the paper prints under the stem. */
export const mcBodyMarkdown = (item: McLayout): string[] =>
  (item.options ?? []).map((option) => option.textMd);
