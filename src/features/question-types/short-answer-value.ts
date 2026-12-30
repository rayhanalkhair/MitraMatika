// Whether two ways of writing a short answer mean the same value: numbers (Indonesian formats,
// fractions, mixed numbers, percent, with a unit) and plain expressions. It says "different" only
// when that is proven.
import { parse } from "mathjs";
import {
  evaluateClaim,
  evaluateNumber,
  parseMachineNumber,
  parseNumber,
} from "@/features/verification";
import { MAX_VALUE_LENGTH, plain } from "./quantity";

export type ValueComparison = "equal" | "different" | "unknown";

/**
 * How a text writes numbers: "written" is Indonesian (comma decimal, dot thousands), "machine" is
 * the model's machine field (dot decimal).
 */
export type ValueFormat = "written" | "machine";

export interface CompareOptions {
  a?: ValueFormat;
  b?: ValueFormat;
  /** The unit the question asks for: either side may carry it or leave it out. */
  unit?: string | null;
}

interface Value {
  // The number it stands for; null for algebra with variables.
  number: number | null;
  // The text in machine syntax when it is not a plain number ("5 pi", "(x+1)/(2)").
  expression: string | null;
  unit: string;
  // Decimals it is written with; Infinity for an exact value (a fraction or an expression).
  places: number;
}

const CONSTANTS = new Set(["pi", "e"]);

// Units that may be left out. A closed list: a letter or pi must never pass as a unit.
const WORD_UNITS =
  "mm|cm|dm|km|hm|dam|kg|mg|ml|ton|ons|meter|gram|liter|detik|menit|jam|hari|minggu|bulan|tahun|orang|buah|derajat|persen|satuan";
const LETTER_UNITS = "m|g|L|l|s";
// The longest unit read: a model's unit field has no business being longer.
const MAX_UNIT_LENGTH = 40;
const PER = `(?:/(?:${WORD_UNITS}|${LETTER_UNITS})(?:\\^[23])?)?`;
const UNIT_SUFFIX = new RegExp(
  // A one-letter unit needs a space, so "5s" stays algebra.
  `(?:(%|°C?)|(?<=[\\d) ])((?:${WORD_UNITS})(?:\\^[23])?${PER})|(?<= )((?:${LETTER_UNITS})(?:\\^[23])?${PER}))$`,
);

// One name per unit, so "5 liter" and "5 l" carry the same one.
const UNIT_NAMES: Record<string, string> = {
  persen: "%",
  derajat: "°",
  meter: "m",
  gram: "g",
  liter: "L",
  l: "L",
  Rp: "rp",
  rupiah: "rp",
};
const unitName = (unit: string) => UNIT_NAMES[unit] ?? unit;

// LaTeX that carries structure, rewritten before the shared clean-up drops the braces.
function structured(text: string): string {
  return (
    text
      .replace(/\s+/g, " ")
      .replace(
        /\\[dt]?frac ?\{([^{}]*)\} ?\{([^{}]*)\}/g,
        (_, top: string, bottom: string) => {
          const [a, b] = [top.trim(), bottom.trim()];
          // Two numbers keep the space form, so "1\frac{1}{2}" is a mixed number.
          return /^\d+$/.test(a) && /^\d+$/.test(b) ? ` ${a}/${b}` : `(${a})/(${b})`;
        },
      )
      .replace(/\\sqrt ?\{([^{}]*)\}/g, " sqrt($1)")
      .replace(/\\(?:cdot|times)|×/g, "*")
      // "1,5 x 10^3": an x before a power of ten is a times sign, not a variable.
      .replace(/(\d) ?x ?(?=10 ?\^)/g, "$1*")
  );
}

// The one-letter variables of an expression; null when it names anything longer (a word is not
// algebra) or does not parse.
function variablesOf(expression: string): string[] | null {
  try {
    const node = parse(expression);
    const called = new Set<unknown>(
      node
        .filter((child) => child.type === "FunctionNode")
        .map((child) => (child as unknown as { fn: unknown }).fn),
    );
    const names = node
      .filter((child) => child.type === "SymbolNode" && !called.has(child))
      .map((child) => (child as unknown as { name: string }).name)
      .filter((name) => !CONSTANTS.has(name));
    return names.every((name) => name.length === 1) ? [...new Set(names)] : null;
  } catch {
    return null;
  }
}

function placesOf(text: string, format: ValueFormat): number {
  if (text.includes("/")) return Number.POSITIVE_INFINITY;
  if (format === "written") {
    if (text.includes(",")) return /,(\d+)/.exec(text)?.[1].length ?? 0;
    if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(text)) return 0;
  }
  return /\.(\d+)/.exec(text)?.[1].length ?? 0;
}

function numberOf(text: string, format: ValueFormat): number | null {
  const mixed = /^(-?) ?(\d+) (\d+)\/(\d+)$/.exec(text);
  if (mixed) {
    const [, sign, whole, top, bottom] = mixed;
    if (Number(bottom) === 0) return null;
    return (sign ? -1 : 1) * (Number(whole) + Number(top) / Number(bottom));
  }
  // "1 000", "2 3" and "2, 3" are not one number.
  if (/\d \d|[,;] /.test(text)) return null;
  return format === "machine" ? parseMachineNumber(text) : parseNumber(text);
}

const askedUnit = (unit?: string | null) =>
  unit && unit.length <= MAX_UNIT_LENGTH ? plain(unit) : "";

// Algebra that may just be a number with its unit written against it ("100m").
const maybeUnit = (value: Value) =>
  value.number === null && /^-?[\d.]+ ?[mgLls]$/.test(value.expression ?? "");

function read(text: string, format: ValueFormat, asked?: string | null): Value | null {
  if (text.length > MAX_VALUE_LENGTH) return null;
  let rest = plain(structured(text)).replace(/π/g, " pi ").replace(/\s+/g, " ").trim();
  let unit = "";
  const wanted = askedUnit(asked);
  // Only a whole unit: "m" is not the end of "cm".
  if (
    wanted &&
    rest.toLowerCase().endsWith(wanted.toLowerCase()) &&
    /[\d) ]$/.test(rest.slice(0, -wanted.length))
  ) {
    rest = rest.slice(0, -wanted.length).trim();
    unit = unitName(wanted);
  }
  const currency = /^Rp\.? ?/i.exec(rest);
  if (currency) {
    rest = rest.slice(currency[0].length).replace(/,-$/, "");
    unit = "rp";
  }
  const suffix = UNIT_SUFFIX.exec(rest);
  if (suffix && suffix.index > 0) {
    unit = unitName(suffix[0]);
    rest = rest.slice(0, suffix.index).trim();
  }
  // A pair such as "(2,3)" is a point, not a number.
  if (rest === "" || /^\([^()]*[,;][^()]*\)$/.test(rest)) return null;
  const percent = unit === "%";
  const scaled = (number: number, places: number) => ({
    number: percent ? number / 100 : number,
    places: percent ? places + 2 : places,
  });
  const number = numberOf(rest, format);
  if (number !== null) {
    const places = / \d+\//.test(rest)
      ? Number.POSITIVE_INFINITY
      : placesOf(rest, format);
    return { ...scaled(number, places), expression: null, unit };
  }
  const expression = format === "written" ? rest.replace(/(\d),(\d)/g, "$1.$2") : rest;
  const variables = variablesOf(expression);
  if (variables === null) return null;
  if (variables.length > 0) {
    return { number: null, expression, unit, places: Number.POSITIVE_INFINITY };
  }
  const constant = evaluateNumber(expression);
  return constant === null
    ? null
    : { ...scaled(constant, Number.POSITIVE_INFINITY), expression, unit };
}

// Equal, or one is the other rounded to at least two decimals ("7,33" for 7*pi/3).
function close(x: number, y: number, a: number, b: number): boolean {
  // Compared as numbers: written out again, "3.142" would read as three thousand.
  if (Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y))) return true;
  const places = Math.min(a, b);
  return places >= 2 && a !== b && Math.abs(x - y) <= 0.5 * 10 ** -places + 1e-12;
}

function compareExpressions(a: string, b: string): ValueComparison {
  const first = variablesOf(a);
  const second = variablesOf(b);
  if (first === null || second === null) return "unknown";
  const { status } = evaluateClaim({
    type: "expression_equivalent",
    a,
    b,
    variables: [...new Set([...first, ...second])],
  });
  return status === "pass" ? "equal" : status === "fail" ? "different" : "unknown";
}

const sameWords = (a: string, b: string) =>
  a.length <= MAX_VALUE_LENGTH &&
  a
    .replace(/[$\s]+/g, " ")
    .trim()
    .toLowerCase() ===
    b
      .replace(/[$\s]+/g, " ")
      .trim()
      .toLowerCase();

function compareAs(a: string, b: string, options: CompareOptions): ValueComparison {
  const x = read(a, options.a ?? "written", options.unit);
  const y = read(b, options.b ?? "written", options.unit);
  if (!x || !y) return sameWords(a, b) ? "equal" : "unknown";
  const percent = (x.unit === "%") !== (y.unit === "%");
  // Different units ("5 cm", "5 m") cannot be told apart from a conversion, and neither can a
  // unit other than the one asked for.
  const asked = unitName(askedUnit(options.unit));
  const units = [x.unit, y.unit, asked].filter((unit) => unit !== "");
  if (new Set(units.map((unit) => unit.toLowerCase())).size > 1 && !percent) {
    return "unknown";
  }
  if (maybeUnit(x) || maybeUnit(y)) return "unknown";
  if (x.number === null || y.number === null) {
    return compareExpressions(
      x.expression ?? String(x.number),
      y.expression ?? String(y.number),
    );
  }
  if (close(x.number, y.number, x.places, y.places)) return "equal";
  // "25%" is 0.25, and is also what "25" means when the question asks for a percentage.
  if (percent) {
    const whole = (value: Value) =>
      value.unit === "%"
        ? { number: (value.number ?? 0) * 100, places: value.places - 2 }
        : { number: value.number ?? 0, places: value.places };
    const [p, q] = [whole(x), whole(y)];
    if (close(p.number, q.number, p.places, q.places)) return "equal";
  }
  return "different";
}

// "12.000" in a machine field may be twelve thousand written a teacher's way.
const thousands = (text: string) => /\d\.\d{3}(?!\d)/.test(text);

export function compareValues(
  a: string,
  b: string,
  options: CompareOptions = {},
): ValueComparison {
  const result = compareAs(a, b, options);
  if (result !== "different") return result;
  // What the counterpart decides: a machine side is read again as written.
  const again = (["a", "b"] as const).some(
    (side) =>
      options[side] === "machine" &&
      thousands(side === "a" ? a : b) &&
      compareAs(a, b, { ...options, [side]: "written" }) === "equal",
  );
  return again ? "equal" : result;
}

/** Whether a machine answer is a value the app can work with: a number or an expression. */
export function isEvaluable(machine: string): boolean {
  const value = read(machine, "machine");
  if (!value) return false;
  if (value.number !== null) return true;
  const expression = value.expression ?? "";
  return compareExpressions(expression, expression) === "equal";
}

/** The machine form of an answer a teacher typed: its number or expression. */
export function machineValueOf(display: string, unit?: string | null): string {
  const value = read(display, "written", unit);
  if (!value) return display.replace(/\$/g, "").trim();
  return value.expression ?? String(value.number);
}
