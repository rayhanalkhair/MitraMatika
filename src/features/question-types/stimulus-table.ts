// A Markdown table the model wrote into a stimulus's text, moved into the table figure that the
// review page, the PDF and the Word file already draw. Text renderers do not draw Markdown tables,
// so left in the text it would print as rows of pipes.
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import type { StimulusContent } from "./stimulus";

// "|---|:---:|", "--- | ---": a dash run of three or more per cell, optional colons for alignment.
const RULE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;

const isRow = (line: string) => line.includes("|") && line.trim().length > 0;

// The cells of one row: outer pipes dropped, split on pipes that are not escaped.
function cellsOf(line: string): string[] {
  const inner = line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "");
  return inner.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, "|").trim());
}

interface Found {
  start: number;
  end: number; // exclusive line index
  headers: string[];
  rows: string[][];
}

function findTable(lines: string[]): Found | null {
  for (let i = 0; i + 2 < lines.length; i += 1) {
    if (!isRow(lines[i]) || !RULE.test(lines[i + 1]) || !isRow(lines[i + 2])) continue;
    let end = i + 2;
    while (end < lines.length && isRow(lines[end]) && !RULE.test(lines[end])) end += 1;
    return {
      start: i,
      end,
      headers: cellsOf(lines[i]),
      rows: lines.slice(i + 2, end).map(cellsOf),
    };
  }
  return null;
}

export const hasMarkdownTable = (text: string) => findTable(text.split("\n")) !== null;

/**
 * The stimulus with its first Markdown table as a table figure. Unchanged (the same object) when it
 * already has a figure, holds no table, or the table does not fit a table figure.
 */
export function liftMarkdownTable<T extends StimulusContent>(stimulus: T): T {
  if (stimulus.figure) return stimulus;
  const lines = stimulus.bodyMd.split("\n");
  const found = findTable(lines);
  if (!found) return stimulus;
  const parsed = parseFigure({ kind: "table", headers: found.headers, rows: found.rows });
  if (!parsed.ok) return stimulus;
  const bodyMd = [...lines.slice(0, found.start), ...lines.slice(found.end)]
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const figure: FigureSpec = parsed.spec;
  return { ...stimulus, bodyMd, figure };
}
