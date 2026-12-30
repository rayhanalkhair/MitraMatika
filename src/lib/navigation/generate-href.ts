import type { Grade } from "@/lib/grades";
import { ANSWER_ROWS, type AnswerRows } from "@/lib/question-types";

export type { AnswerRows };

/**
 * Buat Soal with the grade, the topic and the questions already chosen ("Coba lagi",
 * "Buat n soal lagi"): the answer rows go with the total, so a retry asks for the same types.
 */
export function generateHref(
  grade: Grade,
  topic: string,
  count: number,
  rows?: AnswerRows,
): string {
  let left = count;
  let extra = "";
  for (const row of ANSWER_ROWS) {
    const asked = Math.min(rows?.[row.key] ?? 0, left);
    if (asked <= 0) continue;
    left -= asked;
    extra += `&${row.param}=${String(asked)}`;
  }
  return `/generate?grade=${String(grade)}&topic=${encodeURIComponent(topic)}&count=${String(count)}${extra}`;
}
