/** The isian singkat part of a request; the rest of its count is multiple choice. */
export interface AnswerRows {
  shortAnswer: number;
  hitungan: number;
}

/**
 * Buat Soal with the topic and the questions already chosen ("Coba lagi", "Buat n soal lagi"):
 * the answer rows go with the total, so a retry asks for the same types.
 */
export function generateHref(topic: string, count: number, rows?: AnswerRows): string {
  const short = Math.min(rows?.shortAnswer ?? 0, count);
  const hitungan = Math.min(rows?.hitungan ?? 0, count - short);
  const extra =
    (short > 0 ? `&isian=${String(short)}` : "") +
    (hitungan > 0 ? `&hitungan=${String(hitungan)}` : "");
  return `/generate?topic=${encodeURIComponent(topic)}&count=${String(count)}${extra}`;
}
