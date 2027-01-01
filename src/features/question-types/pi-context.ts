// The value of pi a question tells students to use, with the key it is judged against.
import { ROUNDED, type AnswerRules } from "@/lib/answer-rules";
import {
  differOnlyByPi,
  parseMachineNumber,
  piStatement,
  type PiContext,
  type WrittenNumber,
} from "@/features/verification";
import type { StructuralFinding } from "./mc-checks";
import { parseQuantity, plain } from "./quantity";
import { typeDef, type BuiltQuestionType, type GeneratedQuestion } from "./registry";

interface PiQuestion {
  stem_md: string;
  options?: readonly { label: string; text_md: string }[];
  correctLabel?: string;
  answer?: { display_md?: string; machine?: string };
}

// What may stand before a number without changing it: a name with its sign ("Luas juring =")
// or a hedge ("≈"). Other words ("kurang dari", "bukan") may change it, so they are not read.
const LEAD = /^(?:(?:≈|±|~|kira-kira|sekitar)\s*|\p{L}+(?:\s+\p{L}+)*\s*[=:≈]\s*)+/u;
// "cm persegi", "satuan luas": words of the unit that parseQuantity does not know.
const UNIT_WORDS = /\s*(?:persegi|kubik|satuan(?:\s+(?:luas|panjang|volume))?)$/i;

/** A key that is one number, read for certain; undefined for one left in pi or in words. */
function writtenNumber(text: string): WrittenNumber | undefined {
  const written = plain(
    text.replace(/\{,\}/g, ",").replace(/\\(?:approx|pm|sim)(?![A-Za-z])/g, " "),
  )
    .replace(LEAD, "")
    .replace(UNIT_WORDS, "")
    .replace(UNIT_WORDS, "");
  if (/π|\bpi\b/i.test(written)) return undefined;
  const quantity = parseQuantity(written);
  if (!quantity) return undefined;
  const places = /\d,(\d+)/.exec(written)?.[1].length ?? 0;
  // A percentage is held as a fraction: two more places.
  return {
    value: quantity.value,
    decimals: quantity.unit === "%" ? places + 2 : places,
  };
}

export function piContext(
  question: PiQuestion,
  stimulusMd?: string,
): PiContext | undefined {
  const text = `${question.stem_md}\n${stimulusMd ?? ""}`;
  const pi = piStatement(text);
  if (!pi) return undefined;
  const keyed =
    question.options?.find((option) => option.label === question.correctLabel)?.text_md ??
    question.answer?.display_md;
  return {
    pi,
    key: keyed === undefined ? undefined : writtenNumber(keyed),
    rounded: ROUNDED.test(text),
  };
}

// The findings that compare the key with the machine value.
const MISMATCH: ReadonlySet<StructuralFinding["code"]> = new Set([
  "key_not_final_answer",
  "accepted_not_equal",
]);

/**
 * The structural findings that refuse a new question. A mismatch between the key and the machine
 * value that the stated pi alone explains does not: verification flags it as a failed claim.
 */
export function refusingFindings(
  type: BuiltQuestionType,
  question: GeneratedQuestion,
  {
    inSet,
    stimulusMd,
    rules,
  }: { inSet?: boolean; stimulusMd?: string; rules?: AnswerRules | null },
): StructuralFinding[] {
  const check = (candidate: GeneratedQuestion) =>
    typeDef(type).structuralChecks(candidate, { inSet, rules });
  const findings = check(question);
  const context = piContext(question, stimulusMd);
  if (findings.length === 0 || !context?.key || !("answer" in question)) return findings;
  const value = parseMachineNumber(question.answer.machine);
  if (value === null || !differOnlyByPi(context, value)) return findings;
  const asKeyed = check({
    ...question,
    answer: { ...question.answer, machine: String(context.key.value) },
  });
  return findings.filter(
    (finding) =>
      !MISMATCH.has(finding.code) || asKeyed.some(({ code }) => code === finding.code),
  );
}
