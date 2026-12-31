// What the question actions share when a save is refused.
import type { z } from "zod";

/** Field paths of what is wrong, e.g. "stemMd" or "options.2.textMd"; empty when not an object. */
export function invalidFields(error: z.ZodError): string[] {
  const fields = new Set<string>();
  for (const issue of error.issues) {
    if (issue.path.length > 0) fields.add(issue.path.join("."));
  }
  return [...fields];
}

/**
 * The service names a step by its place among the saved (non-blank) steps, `steps.1`; the form
 * names it by its row, `steps.2.textMd`. Other paths already are form names.
 */
export function toFormPath(path: string, rows: unknown): string {
  const match = /^steps\.(\d+)$/.exec(path);
  if (!match) return path;
  const filled: number[] = [];
  if (Array.isArray(rows)) {
    rows.forEach((row: unknown, index) => {
      const text = (row as { textMd?: unknown } | null)?.textMd;
      if (typeof text === "string" && text.trim() !== "") filled.push(index);
    });
  }
  const row = filled.at(Number(match[1]));
  return row === undefined ? "steps" : `steps.${String(row)}.textMd`;
}

// A database error message carries the SQL parameters, which include the question text. Log only
// the error name and the Postgres code.
export function safeErrorSummary(error: unknown): {
  name: string;
  code: string | null;
} {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return {
    name: error instanceof Error ? error.name : typeof error,
    code: typeof code === "string" ? code : null,
  };
}
