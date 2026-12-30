// What the labels of measured parts decide about their lengths, so a drawing keeps their ratio and
// never draws a side labelled longer as the shorter one.
import { lengthOf, type Measure } from "../spec";

const METRES: Record<string, number> = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000 };

const NUMBER = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?`;
const UNIT = /^(.+?)(mm|cm|dm|km|m)$/;
const CONSTANT = new RegExp(`^(${NUMBER})$`);
// "x", "2x", "½x", "1/2x", "x/2", "2x+3".
const TERM = new RegExp(
  `^(\\d+/\\d+|½|¼|¾|${NUMBER})?([a-z])(?:/(\\d+))?(?:([+-])(${NUMBER}))?$`,
);

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

/** `a` times the variable plus `b`; no variable for a plain number. */
export interface Size {
  variable?: string;
  a: number;
  b: number;
}

function numberOf(text: string): number {
  const grouped = /^\d{1,3}(?:\.\d{3})+(?:,|$)/.test(text);
  return Number((grouped ? text.replace(/\./g, "") : text).replace(",", "."));
}

function coefficient(text: string): number {
  if (text in FRACTIONS) return FRACTIONS[text];
  const [top, bottom = "1"] = text.split("/");
  return numberOf(top) / Number(bottom);
}

function readLabel(label: string): { size: Size; unit?: string } | undefined {
  const written = label.replace(/\s/g, "");
  const [, measured = written, unit] = UNIT.exec(written) ?? [];
  // Only a bracket round the whole length is dropped: "2(x+3)" is not "2x+3".
  const body = measured.replace(/^\(([^()]*)\)$/, "$1");
  const constant = CONSTANT.exec(body);
  if (constant) return { size: { a: 0, b: numberOf(constant[1]) }, unit };
  const term = TERM.exec(body);
  if (!term) return undefined;
  const [, times = "1", variable, over = "1", sign, plus = "0"] = term;
  const a = coefficient(times) / Number(over);
  const b = (sign === "-" ? -1 : 1) * numberOf(plus);
  return a > 0 && Number.isFinite(a) ? { size: { variable, a, b }, unit } : undefined;
}

/** What each label says, in one unit; undefined for no label or one that says no size. */
export function sizesOf(
  measures: readonly (Measure | undefined)[],
): (Size | undefined)[] {
  const read = measures.map((m) => (m?.label ? readLabel(m.label) : undefined));
  // A label without a unit is in that of the variable labels, else of the first label with one.
  const unit = (read.find((r) => r?.size.variable && r.unit) ?? read.find((r) => r?.unit))
    ?.unit;
  return read.map((r) => {
    if (!r) return undefined;
    const k = unit && r.unit ? METRES[r.unit] / METRES[unit] : 1;
    return { ...r.size, a: r.size.a * k, b: r.size.b * k };
  });
}

/** 1 when `a` is longer than `b` for every positive value of the variable, -1, 0, or unknown. */
export function compareSizes(a: Size | undefined, b: Size | undefined) {
  if (!a || !b) return undefined;
  if (a.variable && b.variable && a.variable !== b.variable) return undefined;
  if (a.a === b.a && a.b === b.b) return 0;
  if (a.a >= b.a && a.b >= b.b) return 1;
  if (a.a <= b.a && a.b <= b.b) return -1;
  return undefined;
}

// The multiples of the first variable that at least two parts are written in.
function sharedMultiples(sizes: readonly (Size | undefined)[]) {
  const multiple = (s: Size | undefined) => (s?.b === 0 ? s.variable : undefined);
  const shared = sizes
    .map(multiple)
    .find((v, i, all) => v !== undefined && all.indexOf(v) !== i);
  return shared === undefined
    ? null
    : sizes.map((s) => (multiple(s) === shared ? s?.a : undefined));
}

/**
 * The lengths to draw from. When every part that says a size is a number, or a multiple of one
 * variable, they are in that ratio. Else parts written as multiples of one variable keep theirs
 * and the others are left out; else each is what `lengthOf` reads.
 */
export function drawnLengths(
  measures: readonly (Measure | undefined)[],
): (number | undefined)[] {
  const labelled = sizesOf(measures);
  const sizes = measures.map((m, i): Size | undefined => {
    if (labelled[i]) return labelled[i];
    return m?.length === undefined ? undefined : { a: 0, b: m.length };
  });
  const known = sizes.filter((s) => s !== undefined);
  const variables = new Set(known.map((s) => s.variable));
  const oneRatio =
    variables.size === 1 && (variables.has(undefined) || known.every((s) => s.b === 0));
  return oneRatio
    ? sizes.map((s) => (s ? (s.variable ? s.a : s.b) : undefined))
    : (sharedMultiples(sizes) ??
        // A number on a label is in the common unit; anything else is read as it was.
        measures.map((m, i) =>
          labelled[i] && !labelled[i].variable ? labelled[i].b : lengthOf(m),
        ));
}

/** `drawn`, with what the labels put in order made so: the longer one is lengthened. */
export function inOrder(
  measures: readonly (Measure | undefined)[],
  drawn: readonly number[],
): number[] {
  const sizes = sizesOf(measures);
  const lengths = [...drawn];
  // Once per part is enough for a change to reach every part it bears on.
  drawn.forEach(() => {
    lengths.forEach((_, i) => {
      lengths.forEach((other, j) => {
        const order = compareSizes(sizes[i], sizes[j]);
        if (order === 0) lengths[i] = Math.max(lengths[i], other);
        if (order === 1 && lengths[i] < other * 1.05) lengths[i] = other * 1.25;
      });
    });
  });
  return lengths;
}

/** How long `a` is drawn against `b`, never against what their labels say. */
export function ratioBetween(
  a: Measure | undefined,
  b: Measure | undefined,
  fallback: number,
): number {
  const [x, y] = drawnLengths([a, b]);
  const ratio = x !== undefined && y !== undefined && y > 0 ? x / y : fallback;
  const [first, second] = sizesOf([a, b]);
  const order = compareSizes(first, second);
  if (order === 0) return 1;
  if (order === 1 && ratio <= 1) return Math.max(1 / ratio, 1.3);
  if (order === -1 && ratio >= 1) return Math.min(1 / ratio, 1 / 1.3);
  return ratio;
}
