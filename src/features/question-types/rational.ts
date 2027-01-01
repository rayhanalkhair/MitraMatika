// Exact fractions, so that rounding at a half is decided on the decimal digits and not on a binary
// float. Bounded: the text read here is model or teacher input.
import { parse } from "mathjs";

export interface Rational {
  top: bigint;
  /** Always positive. */
  bottom: bigint;
}

const MAX_DIGITS = 400;
const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);

const abs = (n: bigint) => (n < ZERO ? -n : n);
const digits = (n: bigint) => abs(n).toString().length;
const tenTo = (exponent: number) => BigInt(`1${"0".repeat(exponent)}`);

export function ratio(top: bigint, bottom: bigint): Rational | null {
  if (bottom === ZERO) return null;
  let [a, b] = [abs(top), abs(bottom)];
  while (b !== ZERO) [a, b] = [b, a % b];
  const sign = bottom < ZERO ? -ONE : ONE;
  const reduced = { top: (sign * top) / a, bottom: (sign * bottom) / a };
  return digits(reduced.top) > MAX_DIGITS || digits(reduced.bottom) > MAX_DIGITS
    ? null
    : reduced;
}

/** A dot decimal, with or without an exponent. */
export function fromDecimal(text: string): Rational | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = "", exponent = "0"] = match;
  const scale = Number(exponent) - fraction.length;
  if (Math.abs(scale) > MAX_DIGITS || whole.length + fraction.length > MAX_DIGITS) {
    return null;
  }
  const top = BigInt(`${sign}${whole}${fraction}`);
  return scale < 0 ? ratio(top, tenTo(-scale)) : ratio(top * tenTo(scale), ONE);
}

export const add = (a: Rational, b: Rational) =>
  ratio(a.top * b.bottom + b.top * a.bottom, a.bottom * b.bottom);
export const negate = (a: Rational): Rational => ({ top: -a.top, bottom: a.bottom });
export const multiply = (a: Rational, b: Rational) =>
  ratio(a.top * b.top, a.bottom * b.bottom);
export const divide = (a: Rational, b: Rational) =>
  ratio(a.top * b.bottom, a.bottom * b.top);

export const equals = (a: Rational, b: Rational) => a.top * b.bottom === b.top * a.bottom;

/** Whether the two are no further apart than `limit`. */
export const within = (a: Rational, b: Rational, limit: Rational) =>
  abs(a.top * b.bottom - b.top * a.bottom) * limit.bottom <=
  limit.top * a.bottom * b.bottom;

/** Half away from zero, the rounding taught at school. */
export function roundTo({ top, bottom }: Rational, places: number): Rational {
  const scale = tenTo(places);
  const units = (TWO * abs(top) * scale + bottom) / (TWO * bottom);
  return { top: top < ZERO ? -units : units, bottom: scale };
}

/** The rounding as a dot decimal without trailing zeros. */
export function roundedText(value: Rational, places: number): string {
  const { top } = roundTo(value, places);
  const padded = abs(top)
    .toString()
    .padStart(places + 1, "0");
  const whole = padded.slice(0, padded.length - places);
  const fraction = padded.slice(padded.length - places).replace(/0+$/, "");
  return `${top < ZERO ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

function power(base: Rational, exponent: Rational): Rational | null {
  if (exponent.bottom !== ONE) return null;
  const times = Number(abs(exponent.top));
  if (Math.max(digits(base.top), digits(base.bottom)) * times > MAX_DIGITS) return null;
  let result: Rational = { top: ONE, bottom: ONE };
  for (let i = 0; i < times; i++) {
    result = { top: result.top * base.top, bottom: result.bottom * base.bottom };
  }
  return exponent.top < ZERO
    ? ratio(result.bottom, result.top)
    : ratio(result.top, result.bottom);
}

interface Node {
  type: string;
  value?: unknown;
  content?: Node;
  fn?: unknown;
  args?: Node[];
}

function walk(node: Node): Rational | null {
  if (node.type === "ConstantNode") {
    return typeof node.value === "number" ? fromDecimal(String(node.value)) : null;
  }
  if (node.type === "ParenthesisNode") return node.content ? walk(node.content) : null;
  if (node.type !== "OperatorNode") return null;
  const [a, b] = (node.args ?? []).map(walk);
  if (!a) return null;
  if (node.fn === "unaryMinus") return negate(a);
  if (node.fn === "unaryPlus") return a;
  if (!b) return null;
  switch (node.fn) {
    case "add":
      return add(a, b);
    case "subtract":
      return add(a, negate(b));
    case "multiply":
      return multiply(a, b);
    case "divide":
      return divide(a, b);
    case "pow":
      return power(a, b);
    default:
      return null;
  }
}

/** An expression of plain arithmetic worked out exactly; null for a root, pi and the like. */
export function exactArithmetic(expression: string): Rational | null {
  try {
    return walk(parse(expression));
  } catch {
    return null;
  }
}
