// Nothing makes a model's computation say what its statement says. It counts only when the value it
// was computed against is the statement's answer, the whole of what it ends in; a value that is only
// a part of that, or one of the givens, leaves the statement to the second solve.
import { evaluateNumber, parseNumber } from "@/features/verification";
import type { ComplexStatement } from "./complex-choice-schema";
import { parseQuantity, plain } from "./quantity";

type Check = NonNullable<ComplexStatement["check"]>;

const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

// The statement's notation brought down to plain text and numbers; "{,}" is the decimal comma.
const notation = (text: string) => plain(text.replace(/\{,\}/g, ","));

const NUMBER = String.raw`-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?:\/\d+)?`;
const SCIENTIFIC = String.raw`(-?\d+(?:,\d+)?)\s*(?:\\times|\\cdot|×)\s*10\^\{?(-?\d+)\}?`;
// What may follow the answer: a percent or degree sign, unit words and the full stop.
const UNIT_TAIL = String.raw`(?:\s*(?:%|°C?)|\s+[A-Za-z]{2,}(?:\^[23])?|\s*[mgl](?:\^[23])?(?![A-Za-z])|\/[A-Za-z]+)*[\s.!]*$`;
const ENDING = new RegExp(`(?:${SCIENTIFIC}|(${NUMBER}(?:\\s*%)?))(?=${UNIT_TAIL})`);

const RELATION = /(?:=|<|>|≤|≥|≠|\\(?:leq?|geq?|neq?))$/;
// An earlier answer joined to this one: "x = 2 atau x = 5".
const LISTED = /[=<>≤≥][^=<>≤≥]*\d.*(?:\b(?:atau|dan|serta)\b|;|,(?!\d))/;
// A word that makes the number before it and the number after it one answer.
const JOINER =
  /^(?:atau|dan|serta|kali|tambah|ditambah|kurang|dikurangi|bagi|dibagi|sampai|hingga)$/i;

// Whether what follows `head` is the whole answer: nothing comes before it, a relation, or a word.
// After anything else (an operator, a bracket, a comma, another number, a compound measure) the
// value is only part of the answer.
function leadsToAnswer(head: string): boolean {
  const before = head.trim();
  if (before === "") return true;
  if (RELATION.test(before)) {
    const clause = before.split(/\b(?:maka|sehingga|jadi)\b/i).at(-1) ?? "";
    return !LISTED.test(clause);
  }
  const word = /(?:^|\s)([A-Za-z]{2,}):?$/.exec(before);
  if (!word || JOINER.test(word[1])) return false;
  return !/\d\s*$/.test(before.slice(0, word.index));
}

// The number a statement asserts: the one it ends in, read the Indonesian way (comma for
// decimals, dot for thousands). Null when it ends in no single number.
function answerNumber(text: string): number | null {
  const source = notation(text);
  const ending = ENDING.exec(source);
  if (!ending || !leadsToAnswer(source.slice(0, ending.index))) return null;
  // Absent groups are undefined, whatever the type says.
  const [, mantissa, exponent, written] = ending as (string | undefined)[];
  if (written !== undefined) return parseNumber(written.replace(/\s/g, ""));
  const scientific = (parseNumber(mantissa ?? "") ?? Number.NaN) * 10 ** Number(exponent);
  return Number.isFinite(scientific) ? scientific : null;
}

// An algebraic value has no number to look for: the statement must end in its writing.
const squeeze = (text: string) => notation(text).replace(/[\s*{}\\]/g, "");

function endsInExpression(text: string, value: string): boolean {
  const source = notation(text).replace(/[\s.!]+$/, "");
  const wanted = squeeze(value);
  for (let start = source.length - 1; start >= 0; start -= 1) {
    const rest = squeeze(source.slice(start));
    if (rest.length > wanted.length) return false;
    if (rest === wanted && leadsToAnswer(source.slice(0, start))) return true;
  }
  return false;
}

/** The check as it is stored, its value in machine syntax; undefined when it is not about `text`. */
export function checkAbout(text: string, check: Check | undefined): Check | undefined {
  if (check === undefined) return undefined;
  if (check.variables !== undefined) {
    return endsInExpression(text, check.value) ? check : undefined;
  }
  // "1.125" is a decimal to a machine and a thousand to a teacher: the statement decides.
  const machine = /[,%]/.test(check.value) ? null : evaluateNumber(check.value);
  const written = parseNumber(check.value);
  const named = answerNumber(text);
  if (named === null) return undefined;
  const value = [machine, written].find(
    (reading): reading is number => reading !== null && close(named, reading),
  );
  if (value === undefined) return undefined;
  return value === machine ? check : { ...check, value: String(value) };
}

/**
 * The check of a menjodohkan pair, where the response is the whole answer: it counts only when
 * the response is that one value (with its unit) or that one expression. A response that merely
 * names it, such as a point or an equation, is left to the second solve.
 */
export function checkGives(text: string, check: Check | undefined): Check | undefined {
  const kept = checkAbout(text, check);
  if (kept === undefined) return undefined;
  if (kept.variables !== undefined) {
    return squeeze(text) === squeeze(kept.value) ? kept : undefined;
  }
  // "{,}" is the LaTeX decimal comma.
  const quantity = parseQuantity(text.replace(/\{,\}/g, ","));
  const value = /[,%]/.test(kept.value)
    ? parseNumber(kept.value)
    : evaluateNumber(kept.value);
  return quantity !== null && value !== null && close(value, quantity.value)
    ? kept
    : undefined;
}
