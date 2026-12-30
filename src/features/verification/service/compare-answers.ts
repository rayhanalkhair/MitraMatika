import { machineReadings, parseNumber, sameNumber } from "./number";

export type AnswerComparison = "match" | "mismatch" | "incomparable";

function normaliseText(s: string): string {
  return s.trim().replace(/\s+/g, " ").toLowerCase();
}

// One definition of "this option is that answer", shared by the choice_matches_answer claim and
// the structural checks. Two numbers (Indonesian formats, fractions, percent) are compared as
// numbers, two non-numbers as normalised text, and a number against a non-number cannot be
// compared automatically. A side marked "machine" is a model's machine value.
export function compareAnswers(
  a: string,
  b: string,
  syntax: { a?: "machine"; b?: "machine" } = {},
): AnswerComparison {
  const readings = (text: string, machine: "machine" | undefined) => {
    if (machine) return machineReadings(text);
    const value = parseNumber(text);
    return value === null ? [] : [value];
  };
  const x = readings(a, syntax.a);
  const y = readings(b, syntax.b);
  if (x.length > 0 !== y.length > 0) return "incomparable";
  if (x.length > 0) {
    return x.some((i) => y.some((j) => sameNumber(i, j))) ? "match" : "mismatch";
  }
  return normaliseText(a) === normaliseText(b) ? "match" : "mismatch";
}
