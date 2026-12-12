// Nothing makes a model's computation say what its statement says. It counts only when the value it
// was computed against is one the statement names; otherwise the statement is left to the second
// solve.
import { evaluateNumber, parseNumber } from "@/features/verification";
import type { ComplexStatement } from "./complex-choice-schema";
import { parseQuantity } from "./quantity";

type Check = NonNullable<ComplexStatement["check"]>;

const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

// The statement's notation brought down to plain numbers.
const plain = (text: string) =>
  text
    .replace(/\\[dt]?frac\{(-?[\d.,{}]+)\}\{(-?[\d.,{}]+)\}/g, " $1/$2 ")
    .replace(/\{,\}/g, ",")
    .replace(/−/g, "-");

const SCIENTIFIC = /(-?\d+(?:,\d+)?)\s*(?:\\times|\\cdot|×)\s*10\^\{?(-?\d+)\}?/g;
const NUMBER =
  /-?\d{1,3}(?:\.\d{3})+(?:,\d+)?(?:\/\d+)?|-?\d+(?:,\d+)?(?:\/\d+)?(?:\s*\\?%)?/g;

// The numbers a statement names, read the Indonesian way (comma for decimals, dot for thousands).
function namedNumbers(text: string): number[] {
  const source = plain(text);
  const scientific = [...source.matchAll(SCIENTIFIC)].map(
    ([, mantissa, exponent]) =>
      (parseNumber(mantissa) ?? Number.NaN) * 10 ** Number(exponent),
  );
  const written = [...source.matchAll(NUMBER)].map(
    ([match]) => parseNumber(match.replace(/[\s\\]/g, "")) ?? Number.NaN,
  );
  return [...scientific, ...written].filter(Number.isFinite);
}

// An algebraic value has no number to look for: its writing must be in the statement.
const squeeze = (text: string) => plain(text).replace(/[\s$*{}\\]/g, "");

/** The check as it is stored, its value in machine syntax; undefined when it is not about `text`. */
export function checkAbout(text: string, check: Check | undefined): Check | undefined {
  if (check === undefined) return undefined;
  if (check.variables !== undefined) {
    return squeeze(text).includes(squeeze(check.value)) ? check : undefined;
  }
  // "1.125" is a decimal to a machine and a thousand to a teacher: the statement decides.
  const machine = /[,%]/.test(check.value) ? null : evaluateNumber(check.value);
  const written = parseNumber(check.value);
  const named = namedNumbers(text);
  const value = [machine, written].find(
    (reading): reading is number =>
      reading !== null && named.some((number) => close(number, reading)),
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
