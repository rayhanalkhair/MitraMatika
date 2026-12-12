// The layout model of a menjodohkan item: a table of numbered premises beside lettered responses
// with a column to write the letter in, and the pairs on the key and the solutions.
import { matchingAnswer, responseLabel } from "@/lib/question-types";

/** The content of one pinned menjodohkan version. */
export interface MatchingExportVersion {
  type: "matching";
  stemMd: string;
  /** Each with the letter of its response. */
  premises: { textMd: string; response: string }[];
  /** In letter order. */
  responses: string[];
  steps: string[];
  explanationMd: string;
}

export interface MatchingLayout {
  type: "matching";
  premises: { label: string; textMd: string; response: string }[];
  responses: { label: string; textMd: string }[];
  /** The answer as the key prints it. */
  answerMd: string;
}

/** An item of the document model with this layout. */
export type MatchingItem = MatchingLayout & { number: number };

/** Printed above the table. */
export const MATCH_INSTRUCTION =
  "Jodohkan setiap pernyataan di kolom kiri dengan satu pilihan di kolom kanan. " +
  "Tulis hurufnya di kolom Jawab.";
export const MATCH_HEADINGS = ["Pernyataan", "Jawab", "Pilihan"] as const;

export function matchingLayout(version: MatchingExportVersion): MatchingLayout {
  return {
    type: version.type,
    premises: version.premises.map((premise, i) => ({
      label: String(i + 1),
      textMd: premise.textMd,
      response: premise.response,
    })),
    responses: version.responses.map((textMd, i) => ({
      label: responseLabel(i),
      textMd,
    })),
    answerMd: matchingAnswer(version.premises.map((p) => p.response)).display_md,
  };
}

/** The table row by row: there are more responses than premises. */
export const matchingRows = (item: MatchingLayout) =>
  item.responses.map((response, i) => ({
    premise: item.premises.at(i),
    response,
  }));

/** What the key says each pair is worth (partial credit, D-053): an equal share. */
export function matchingShare(item: MatchingLayout, points: number): string {
  const share = Math.round((points / item.premises.length) * 100) / 100;
  return `${String(share).replace(".", ",")} poin per pasangan`;
}

/** The Markdown the paper prints under the stem. */
export const matchingBodyMarkdown = (item: MatchingLayout): string[] => [
  ...item.premises.map((premise) => premise.textMd),
  ...item.responses.map((response) => response.textMd),
];

/** The solutions print no paper body, so each premise is listed with its response. */
export function matchingSolution(item: MatchingLayout): string {
  return item.premises
    .map((premise) => {
      const response = item.responses.find((r) => r.label === premise.response);
      // The response follows the premise: its own full stop would print as ".:".
      const text = premise.textMd.replace(/\.\s*$/, "");
      return `(${premise.label}) ${text}: ${premise.response}. ${response?.textMd ?? ""}`;
    })
    .join("\n");
}
