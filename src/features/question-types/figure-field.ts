// The optional figure of a generated question, on every type. A figure the model got wrong fails
// that one question in the structural checks, never the whole batch at parsing.
import { z } from "zod";
import { checkFigure } from "@/features/figures/checks";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import type { StructuralFinding } from "./mc-checks";

export type AiFigure = { spec: FigureSpec } | { error: string };

export const figureField = z
  .unknown()
  .transform((value): AiFigure | undefined => {
    if (value === undefined || value === null) return undefined;
    // Already read once (a question checked and then passed on).
    const input = isRead(value) ? value.spec : value;
    const parsed = parseFigure(input);
    return parsed.ok ? { spec: parsed.spec } : { error: parsed.error };
  })
  .optional();

const isRead = (value: unknown): value is { spec: unknown } =>
  typeof value === "object" && value !== null && "spec" in value;

/** The stored figure of a generated question: the spec, or null. */
export function figureOf(question: { figure?: AiFigure }): FigureSpec | null {
  return question.figure && "spec" in question.figure ? question.figure.spec : null;
}

// Where the numbers of a figure may come from: the stem, the answer and the claims (with the
// statements and pairs they are about). Not the wrong options.
const SOURCES = [
  "stem_md",
  "answer",
  "verification_claims",
  "statements",
  "premises",
  "responses",
] as const;

function textsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(textsIn);
}

export function figureFindings(question: { figure?: AiFigure }): StructuralFinding[] {
  const { figure } = question;
  if (!figure) return [];
  if ("error" in figure) {
    return [{ code: "figure_invalid", message: "Data gambar tidak dapat dipakai." }];
  }
  const fields = question as unknown as Record<string, unknown>;
  const source = SOURCES.flatMap((key) => textsIn(fields[key]));
  const problems = checkFigure(figure.spec, source);
  return problems.length === 0
    ? []
    : [{ code: "figure_inconsistent", message: problems.join(" ") }];
}
