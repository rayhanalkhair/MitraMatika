// A question may tell students which value of pi to use ("gunakan π ≈ 3,14"). Its key is then
// judged with that value: the full pi gives another number at the key's precision.

export type StatedPi = "3.14" | "22/7";

/** A number as the teacher reads it, with the decimals it is written in. */
export interface WrittenNumber {
  value: number;
  decimals: number;
}

export interface PiContext {
  pi: StatedPi;
  /** The key, when it is one written number (not left in pi). */
  key?: WrittenNumber;
  /** The stored machine answer, which a claim that fits the key vouches for. */
  machine?: string;
}

const VALUES: Record<StatedPi, number> = { "3.14": 3.14, "22/7": 22 / 7 };

const STATED =
  /(?:\\pi|π|\bpi\b|\bphi\b)\s*(?:\\approx|≈|=|adalah)?\s*(3[.,]14(?!\d)|22\s*\/\s*7)/i;

export function statedPi(text: string): StatedPi | null {
  const plain = text
    .replace(/\{,\}/g, ",")
    .replace(/\\[dt]?frac\s*\{\s*22\s*\}\s*\{\s*7\s*\}/g, "22/7")
    .replace(/\$|\\[,;:! ]|~/g, " ");
  const value = STATED.exec(plain)?.[1];
  if (value === undefined) return null;
  return value.startsWith("22") ? "22/7" : "3.14";
}

const PI_SYMBOL = /(?<![A-Za-z_])pi(?![A-Za-z_0-9])/g;

/** Whether an expression computes with a value of pi, by name or written out. */
export const usesPi = (expression: string) =>
  expression.search(PI_SYMBOL) >= 0 || /3\.14|22\s*\/\s*7/.test(expression);

export const withPi = (expression: string, pi: StatedPi) =>
  expression.replace(PI_SYMBOL, `(${pi})`);

export function fitsAt({ value, decimals }: WrittenNumber, computed: number): boolean {
  const residue = 1e-9 * Math.max(1, Math.abs(computed));
  return Math.abs(computed - value) <= 0.5 * 10 ** -decimals + residue;
}

/** `computed` used the full pi: whether the stated one gives the key. */
export const fitsFromFullPi = (key: WrittenNumber, computed: number, pi: StatedPi) =>
  fitsAt(key, (computed * VALUES[pi]) / Math.PI);

/** The full-pi value of something computed with the stated one. */
export const toFullPi = (computed: number, pi: StatedPi) =>
  (computed * Math.PI) / VALUES[pi];

/** The key and a value differ by nothing but which pi was used, whichever used which. */
export const differOnlyByPi = (key: WrittenNumber, value: number, pi: StatedPi) =>
  fitsFromFullPi(key, value, pi) || fitsAt(key, toFullPi(value, pi));
