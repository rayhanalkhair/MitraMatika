// Whether two ways of writing a short answer mean the same value: numbers (Indonesian formats,
// fractions, mixed numbers, percent, with a unit) and plain expressions. It says "different" only
// when that is proven.
import { parse } from "mathjs";
import {
  differOnlyByPi,
  evaluateClaim,
  evaluateNumber,
  parseMachineNumber,
  parseNumber,
  type PiContext,
} from "@/features/verification";
import { statedPlaces, type AnswerRules, type Places } from "@/lib/answer-rules";
import { MAX_VALUE_LENGTH, plain } from "./quantity";
import {
  add,
  divide,
  equals,
  exactArithmetic,
  fromDecimal,
  multiply,
  negate,
  roundedText,
  roundTo,
  within,
  type Rational,
} from "./rational";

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
  // The plain number as written, without its unit, and how to read it.
  source: string;
  format: ValueFormat;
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
const UNIT_NAMES = new Map([
  ["persen", "%"],
  ["derajat", "°"],
  ["meter", "m"],
  ["gram", "g"],
  ["liter", "L"],
  ["l", "L"],
  ["Rp", "rp"],
  ["rupiah", "rp"],
]);
const unitName = (unit: string) => UNIT_NAMES.get(unit) ?? unit;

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
    return { ...scaled(number, places), expression: null, unit, source: rest, format };
  }
  const expression = format === "written" ? rest.replace(/(\d),(\d)/g, "$1.$2") : rest;
  const variables = variablesOf(expression);
  if (variables === null) return null;
  const exact = { expression, unit, source: rest, format };
  if (variables.length > 0) {
    return { ...exact, number: null, places: Number.POSITIVE_INFINITY };
  }
  const constant = evaluateNumber(expression);
  return constant === null
    ? null
    : { ...exact, ...scaled(constant, Number.POSITIVE_INFINITY) };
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

// Only one of the two carries a percent sign.
const onePercent = (x: Value, y: Value) => (x.unit === "%") !== (y.unit === "%");

// Different units ("5 cm", "5 m") cannot be told apart from a conversion, and neither can a
// unit other than the one asked for.
function unitsClash(x: Value, y: Value, unit?: string | null): boolean {
  if (maybeUnit(x) || maybeUnit(y)) return true;
  const units = [x.unit, y.unit, unitName(askedUnit(unit))].filter((name) => name !== "");
  return !onePercent(x, y) && new Set(units.map((name) => name.toLowerCase())).size > 1;
}

function compareAs(a: string, b: string, options: CompareOptions): ValueComparison {
  const x = read(a, options.a ?? "written", options.unit);
  const y = read(b, options.b ?? "written", options.unit);
  if (!x || !y) return sameWords(a, b) ? "equal" : "unknown";
  if (unitsClash(x, y, options.unit)) return "unknown";
  const percent = onePercent(x, y);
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

const rereadings = (a: string, b: string, options: CompareOptions): CompareOptions[] =>
  (["a", "b"] as const)
    .filter((side) => options[side] === "machine" && thousands(side === "a" ? a : b))
    .map((side) => ({ ...options, [side]: "written" as const }));

export function compareValues(
  a: string,
  b: string,
  options: CompareOptions = {},
): ValueComparison {
  const result = compareAs(a, b, options);
  if (result !== "different") return result;
  // What the counterpart decides: a machine side is read again as written.
  const again = rereadings(a, b, options).some(
    (reading) => compareAs(a, b, reading) === "equal",
  );
  return again ? "equal" : result;
}

// A float that no exact arithmetic gives (a root, pi), to the digits it can be trusted for.
const approximate = (value: number | null) =>
  value === null ? null : fromDecimal(String(Number(value.toPrecision(12))));

function plainRational(source: string, format: ValueFormat): Rational | null {
  const decimal = (text: string) => {
    const value = format === "machine" ? parseMachineNumber(text) : parseNumber(text);
    return value === null ? null : fromDecimal(String(value));
  };
  const mixed = /^(-?) ?(\d+) (\d+\/\d+)$/.exec(source);
  if (mixed) {
    const [, sign, whole, rest] = mixed;
    const [left, right] = [decimal(whole), plainRational(rest, format)];
    const sum = left && right && add(left, right);
    return sum && sign ? negate(sum) : sum;
  }
  const parts = source.split("/");
  if (parts.length === 1) return decimal(source);
  const [a, b] = [decimal(parts[0]), decimal(parts[1])];
  return a && b && divide(a, b);
}

// The figure as written: of a percentage, the number before the sign.
const figureOf = ({ expression, source, format }: Value): Rational | null =>
  expression === null
    ? plainRational(source, format)
    : (exactArithmetic(expression) ?? approximate(evaluateNumber(expression)));

/** What a value rounds to, as a dot decimal; null when it is no number. */
export function roundValue(
  value: string,
  places: number,
  format: ValueFormat = "machine",
): string | null {
  const parsed = read(value, format);
  const figure = parsed && parsed.number !== null ? figureOf(parsed) : null;
  return figure && roundedText(figure, places);
}

// One way of reading a written answer beside a value, both as exact numbers on the same scale.
interface Reading {
  written: Rational;
  value: Rational;
  // The decimals the answer is written with; Infinity for a fraction or an expression.
  decimals: number;
}

const NOTHING = { top: BigInt(0), bottom: BigInt(1) };
const WHOLE = { top: BigInt(1), bottom: BigInt(1) };
const HUNDRED = { top: BigInt(100), bottom: BigInt(1) };

function readingsAs(a: string, b: string, options: CompareOptions): Reading[] {
  const x = read(a, options.a ?? "written", options.unit);
  const y = read(b, options.b ?? "written", options.unit);
  if (!x || !y || x.number === null || y.number === null) return [];
  if (unitsClash(x, y, options.unit)) return [];
  const [p, q] = [figureOf(x), figureOf(y)];
  if (!p || !q) return [];
  const decimals = x.unit === "%" ? x.places - 2 : x.places;
  const asRead = { written: p, value: q, decimals };
  if (!onePercent(x, y)) return [asRead];
  // "25%" is 0.25, and is also what "25" means when the question asks for a percentage. A number
  // up to 1 is a part of the whole, unless it is the very figure.
  const bare = x.unit === "%" ? q : p;
  const asked = equals(p, q) || !within(bare, NOTHING, WHOLE) ? [asRead] : [];
  const percent = (value: Value, figure: Rational) =>
    value.unit === "%" ? figure : multiply(figure, HUNDRED);
  const [written, value] = [percent(x, p), percent(y, q)];
  return written && value ? [...asked, { written, value, decimals }] : asked;
}

const readings = (a: string, b: string, options: CompareOptions) =>
  [options, ...rereadings(a, b, options)].flatMap((reading) => readingsAs(a, b, reading));

// "0" is no rounding to read from a key: every small value gives it.
const showsRounding = (pair: Reading) =>
  pair.decimals <= 3 &&
  equals(pair.written, roundTo(pair.value, pair.decimals)) &&
  equals(pair.written, NOTHING) === equals(pair.value, NOTHING);

/** Whether a written number is the value rounded to the decimals it is written with. */
export const isRounding = (
  written: string,
  value: string,
  options: CompareOptions = {},
): boolean => readings(written, value, options).some(showsRounding);

/** Whether a written number and a value round to the same. "0" says nothing of small values. */
export const roundsAlike = (
  written: string,
  value: string,
  places: number,
  options: CompareOptions = {},
): boolean =>
  readings(written, value, options).some((pair) => {
    const rounded = roundTo(pair.written, places);
    return !equals(rounded, NOTHING) && equals(rounded, roundTo(pair.value, places));
  });

/**
 * Whether the written key states the value the way the rule asks: under rounding it is the
 * rounded value, or the exact one written exactly (a fraction or an expression).
 */
export function keyWithinRules(
  written: string,
  value: string,
  rules: AnswerRules | null | undefined,
  options: CompareOptions = {},
): ValueComparison {
  const compared = compareValues(written, value, options);
  if (rules?.exactness.kind !== "round") return compared;
  const { places } = rules.exactness;
  const pairs = readings(written, value, options);
  if (pairs.length === 0) return compared;
  const passes = pairs.some((pair) => {
    const rounded = roundTo(pair.value, places);
    if (equals(pair.written, rounded)) return true;
    return (
      pair.decimals === Number.POSITIVE_INFINITY &&
      compared === "equal" &&
      equals(roundTo(pair.written, places), rounded)
    );
  });
  return passes ? "equal" : "different";
}

/** Whether another form a teacher may accept is allowed: the rule widens or narrows equality. */
export function withinRules(
  form: string,
  value: string,
  rules: AnswerRules | null | undefined,
  options: CompareOptions = {},
): ValueComparison {
  if (rules?.exactness.kind === "round") {
    const same = readings(form, value, options).some((pair) =>
      equals(pair.written, pair.value),
    );
    return same ? "equal" : keyWithinRules(form, value, rules, options);
  }
  const compared = compareValues(form, value, options);
  if (compared === "equal" || rules?.exactness.kind !== "tolerance") return compared;
  const limit = fromDecimal(rules.exactness.amount);
  const near =
    limit !== null &&
    readings(form, value, options).some((pair) =>
      within(pair.written, pair.value, limit),
    );
  return near ? "equal" : compared;
}

// A question that asks for a fraction, a root or pi, not for decimals.
const EXACT_FORM =
  /\bpecahan\b(?!\s+desimal)|\bbentuk\s+akar\b|\bdalam\s+(?:bentuk\s+)?\$?(?:\\pi\b|π|pi\b)/i;

export interface FittedAnswer {
  /** The key as written; null for a worked answer, of which only the value counts. */
  written: string | null;
  /** Null when it cannot be told from the worked answer a teacher typed. */
  value: string | null;
  unit?: string | null;
  /** The stem and the stimulus. */
  texts?: readonly (string | null | undefined)[];
  /** Typed by a teacher, so the value is the key itself and not worked out apart from it. */
  typed?: boolean;
}

/**
 * A teacher's default fitted to one answer, once, when its version is written, so that neither the
 * paper nor the key contradicts the question. The rounding the question states comes first, then
 * the one its key shows. A default rounding is for a worked answer that does not end in time.
 */
export function fitAnswerRules(
  defaults: AnswerRules,
  { written, value, unit, texts = [], typed = false }: FittedAnswer,
  pi?: PiContext,
): AnswerRules {
  const exact: AnswerRules = { ...defaults, exactness: { kind: "exact" } };
  const rounded = (places: Places): AnswerRules => ({
    ...defaults,
    exactness: { kind: "round", places },
  });
  const stated = statedPlaces(...texts);
  if (value === null) {
    // It may be words or algebra, which a default must not ask anyone to round.
    if (stated !== null) return rounded(stated);
    return defaults.exactness.kind === "round" ? exact : defaults;
  }
  const options: CompareOptions = {
    a: written === null ? "machine" : "written",
    b: "machine",
    unit,
  };
  const pairs = readings(written ?? value, value, options);
  if (pairs.length === 0) return exact;
  // Also over a key that does not follow it: the checks refuse that key.
  if (stated !== null) return rounded(stated);

  const number = parseMachineNumber(value);
  if (pi && number !== null && differOnlyByPi(pi, number)) return exact;

  if (!pairs.some((pair) => equals(pair.written, pair.value))) {
    const shown = pairs.find(showsRounding);
    if (shown) return rounded(shown.decimals as Places);
  }
  if (defaults.exactness.kind !== "round") return defaults;
  const { places } = defaults.exactness;
  const [{ value: figure, decimals }] = pairs;
  // What is left of the written keys ends in time, or is a fraction, a root or pi. Of the typed
  // ones, decimals may be a rounding; a whole number never tells.
  if (written !== null) {
    return typed && places > 0 && decimals === places ? defaults : exact;
  }
  const ends = equals(roundTo(figure, places), figure);
  return ends || texts.some((text) => text && EXACT_FORM.test(text)) ? exact : defaults;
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
