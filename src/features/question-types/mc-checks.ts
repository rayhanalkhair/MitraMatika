import {
  compareAnswers,
  machineReadings,
  parseNumber,
  sameNumber,
} from "@/features/verification";
import type { MultipleChoiceQuestion } from "./mc-schema";
import { leftToClaims } from "./pi-context";
import { parseQuantity } from "./quantity";

export type StructuralFindingCode =
  | "options_not_distinct"
  | "key_not_final_answer"
  | "length_out_of_bounds"
  | "mistake_note_missing"
  | "answer_not_evaluable"
  | "accepted_not_equal"
  | "steps_missing"
  | "statement_count"
  | "key_point_count"
  | "correct_count"
  | "response_count"
  | "pairing_not_one_to_one"
  | "figure_invalid"
  | "figure_inconsistent"
  | "figure_missing";

export interface StructuralFinding {
  code: StructuralFindingCode;
  message: string;
}

// Deliberately generous: they exist to stop runaway output, not to police style. Tuned in the pilot.
export const LENGTH_LIMITS = {
  stem: 1_200,
  option: 300,
  explanation: 2_000,
  step: 500,
  maxSteps: 12,
} as const;

// Removes the notation that does not change what a value is: math delimiters, \text{}, \left and
// \right, LaTeX spacing commands and all whitespace. Case is handled by compareAnswers.
function stripMath(text: string): string {
  return text
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\\(?:left|right)\b/g, "")
    .replace(/\\[,;:! ]/g, "")
    .replace(/\\[()[\]]/g, "")
    .replace(/\$/g, "")
    .replace(/(\d)\s+(?=\d)/g, "$1_")
    .replace(/\s+/g, "");
}

// Written decimal count of a plain number; fractions and percentages are not rounded values.
function decimalCount(text: string): number {
  const comma = /^-?\d+,(\d+)$/.exec(text);
  if (comma) return comma[1].length;
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(text)) return 0;
  const dot = /^-?\d+\.(\d+)$/.exec(text);
  return dot ? dot[1].length : 0;
}

// The key is an option's written text, the answer the machine value.
const AGAINST_MACHINE = { b: "machine" } as const;

// A mismatch is reported only when it is proven: two numbers where the option is not the answer
// rounded to the option's own precision, or two plain words. Notation differences between
// expressions are left to the claim verifier.
function provenMismatch(markedText: string, answerText: string): boolean {
  if (compareAnswers(markedText, answerText, AGAINST_MACHINE) !== "mismatch") {
    return false;
  }
  const marked = parseNumber(markedText);
  const answers = machineReadings(answerText);
  if (marked !== null && answers.length > 0) {
    if (/[/%]/.test(markedText)) return true;
    const k = decimalCount(markedText);
    const places = /[.,](\d+)\s*%?$/.exec(answerText)?.[1].length ?? 0;
    if (
      places > k &&
      answers.some((answer) => Math.abs(answer - marked) <= 0.5 * 10 ** -k + 1e-12)
    ) {
      return false;
    }
    return true;
  }
  const word = /^[\p{L}-]+$/u;
  return word.test(markedText) && word.test(answerText);
}

// "0,5 m" and "0,50 m": the same value in the same unit, written differently.
function sameQuantity(a: string, b: string): boolean {
  const x = parseQuantity(a);
  const y = parseQuantity(b);
  return x !== null && x.unit === y?.unit && sameNumber(x.value, y.value);
}

/** Two texts that say the same value, however they are written. */
export function sameValue(a: string, b: string): boolean {
  return compareAnswers(stripMath(a), stripMath(b)) === "match" || sameQuantity(a, b);
}

// Whether "1.200" as the machine answer may also be what an option that is not the key holds.
function holdsTheOtherReading(question: MultipleChoiceQuestion, answer: string) {
  const readings = machineReadings(answer);
  if (readings.length < 2) return false;
  return question.options.some((option) => {
    if (option.label === question.correctLabel) return false;
    const value =
      parseNumber(stripMath(option.text_md)) ?? parseQuantity(option.text_md)?.value;
    return value !== undefined && readings.some((r) => sameNumber(r, value));
  });
}

// The rules for a freshly generated question (D-052). A teacher's edit and the rows written before
// them are held to checkMultipleChoice only.
export function checkGeneratedMultipleChoice(
  question: MultipleChoiceQuestion,
): StructuralFinding[] {
  const findings = checkMultipleChoice(question);
  const wrong = question.options.filter((o) => o.label !== question.correctLabel);
  const missing = wrong.filter((option) => !option.mistake_md);
  if (missing.length > 0) {
    findings.push({
      code: "mistake_note_missing",
      message: `Pilihan salah tanpa catatan kesalahan: ${missing.map((o) => o.label).join(", ")}.`,
    });
  }
  if (wrong.some((o) => (o.mistake_md?.length ?? 0) > LENGTH_LIMITS.option)) {
    findings.push({
      code: "length_out_of_bounds",
      message: `Ada catatan kesalahan yang melebihi ${String(LENGTH_LIMITS.option)} karakter.`,
    });
  }
  return findings;
}

// Pure and deterministic. It reports only what it can prove, so a pair that cannot be compared
// (a number against text) is never a finding; claim verification (P1-12) owns that case.
export function checkMultipleChoice(
  question: MultipleChoiceQuestion,
): StructuralFinding[] {
  const findings: StructuralFinding[] = [];
  const options = question.options.map((option) => ({
    label: option.label,
    text: stripMath(option.text_md),
  }));

  const collisions: string[] = [];
  for (let i = 0; i < options.length; i += 1) {
    for (let j = i + 1; j < options.length; j += 1) {
      if (sameValue(question.options[i].text_md, question.options[j].text_md)) {
        collisions.push(`${options[i].label} dan ${options[j].label}`);
      }
    }
  }
  if (collisions.length > 0) {
    findings.push({
      code: "options_not_distinct",
      message: `Pilihan bernilai sama: ${collisions.join("; ")}.`,
    });
  }

  const answer = stripMath(question.answer.machine);
  const marked = options.find((option) => option.label === question.correctLabel);
  const byPiOnly = leftToClaims(question)(answer);
  if (holdsTheOtherReading(question, answer)) {
    findings.push({
      code: "key_not_final_answer",
      message:
        "Jawaban akhir dapat dibaca sebagai dua bilangan, dan pilihan lain memuat salah satunya.",
    });
  } else if (byPiOnly) {
    // The claims judge it, and flag it rather than refuse it.
  } else if (marked && provenMismatch(marked.text, answer)) {
    findings.push({
      code: "key_not_final_answer",
      message: `Pilihan yang ditandai (${question.correctLabel}) tidak sama dengan jawaban akhir.`,
    });
  } else if (
    !marked ||
    compareAnswers(marked.text, answer, AGAINST_MACHINE) !== "match"
  ) {
    const other = options.find(
      (option) =>
        option.label !== question.correctLabel &&
        compareAnswers(option.text, answer, AGAINST_MACHINE) === "match",
    );
    if (other) {
      findings.push({
        code: "key_not_final_answer",
        message: `Pilihan ${other.label} sama dengan jawaban akhir, tetapi bukan yang ditandai.`,
      });
    }
  }

  if (question.stem_md.length > LENGTH_LIMITS.stem) {
    findings.push({
      code: "length_out_of_bounds",
      message: `Teks soal melebihi ${String(LENGTH_LIMITS.stem)} karakter.`,
    });
  }
  if (question.options.some((option) => option.text_md.length > LENGTH_LIMITS.option)) {
    findings.push({
      code: "length_out_of_bounds",
      message: `Ada pilihan yang melebihi ${String(LENGTH_LIMITS.option)} karakter.`,
    });
  }
  if (question.explanation_md.length > LENGTH_LIMITS.explanation) {
    findings.push({
      code: "length_out_of_bounds",
      message: `Pembahasan melebihi ${String(LENGTH_LIMITS.explanation)} karakter.`,
    });
  }
  if (
    question.steps.length > LENGTH_LIMITS.maxSteps ||
    question.steps.some((step) => step.length > LENGTH_LIMITS.step)
  ) {
    findings.push({
      code: "length_out_of_bounds",
      message: `Langkah penyelesaian melebihi batas (${String(LENGTH_LIMITS.maxSteps)} langkah, ${String(LENGTH_LIMITS.step)} karakter per langkah).`,
    });
  }

  return findings;
}
