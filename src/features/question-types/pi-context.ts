// The value of pi a question tells students to use, with the key it is judged against.
import {
  differOnlyByPi,
  fitsAt,
  fitsFromFullPi,
  machineReadings,
  statedPi,
  usesPi,
  type Claim,
  type PiContext,
  type WrittenNumber,
} from "@/features/verification";
import { parseQuantity, plain } from "./quantity";

interface PiQuestion {
  stem_md: string;
  options?: readonly { label: string; text_md: string }[];
  correctLabel?: string;
  answer?: { display_md?: string; machine?: string };
  verification_claims?: readonly unknown[];
}

// "L = 78,5 cm^2": the name is not part of the number.
const NAME = /^(?:\p{L}+(?:\s*[=:]\s*|\s+))+/u;

function writtenNumber(text: string): WrittenNumber | undefined {
  if (/\\pi|π|\bpi\b/i.test(text)) return undefined;
  const written = plain(text.replace(/\{,\}/g, ",")).replace(NAME, "");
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
  const pi = statedPi(`${question.stem_md}\n${stimulusMd ?? ""}`);
  if (!pi) return undefined;
  const keyed =
    question.options?.find((option) => option.label === question.correctLabel)?.text_md ??
    question.answer?.display_md;
  return {
    pi,
    key: keyed === undefined ? undefined : writtenNumber(keyed),
    machine: question.answer?.machine,
  };
}

const computesPi = (claim: Claim) => {
  switch (claim.type) {
    case "numeric_eval":
      return usesPi(claim.expression);
    case "equation_solution":
      return usesPi(claim.equation);
    case "expression_equivalent":
      return usesPi(claim.a) || usesPi(claim.b);
    case "statement_truth":
      return usesPi(claim.expression ?? "");
    case "choice_matches_answer":
      return false;
  }
};

/**
 * Whether `value` differs from the key only by which pi was used, and a claim is there to judge
 * that: a structural check then says nothing, so the question is flagged and not refused.
 */
export function leftToClaims(question: PiQuestion) {
  const context = piContext(question);
  const claims = (question.verification_claims ?? []) as Claim[];
  return (value: string): boolean => {
    const key = context?.key;
    if (!key || !claims.some(computesPi)) return false;
    return machineReadings(value).some((v) => differOnlyByPi(key, v, context.pi));
  };
}

/**
 * The solver's machine answer, or the question's own when the solver's is the key computed with
 * either pi.
 */
export function asKeyed(
  solver: string,
  context: PiContext | undefined,
  machine: string,
): string {
  const key = context?.key;
  if (!key) return solver;
  const isKey = machineReadings(solver).some(
    (value) => fitsAt(key, value) || fitsFromFullPi(key, value, context.pi),
  );
  return isKey ? machine : solver;
}
