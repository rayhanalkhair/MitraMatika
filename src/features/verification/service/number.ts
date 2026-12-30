function parseDecimal(text: string): number | null {
  let t = text;
  if (t.includes(",")) {
    // When comma present, validate thousands separator groups or no dots
    if (!(/^-?[1-9]\d{0,2}(\.\d{3})*,\d+$/.test(t) || /^-?\d+,\d+$/.test(t))) {
      return null;
    }
    t = t.replace(/\./g, "").replace(",", ".");
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t)) {
    // Thousands separator: require non-zero leading digit
    t = t.replace(/\./g, "");
  }
  // Scientific notation (e.g. "1.5625e19") is checked separately from the
  // comma/thousands-separator handling above, since a model writing a very
  // large or small verification value naturally reaches for it — treating
  // it as unsupported would wrongly mark a genuinely correct answer as
  // unverifiable.
  if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(t)) return null;
  return Number(t);
}

// A number, a fraction or a percentage, its parts read by `decimal`.
function parseWith(raw: string, decimal: (text: string) => number | null): number | null {
  let s = raw.trim().replace(/\s+/g, "").replace(/−/g, "-");
  if (s === "") return null;

  let percent = false;
  if (s.endsWith("%")) {
    percent = true;
    s = s.slice(0, -1);
  }

  const fraction = /^([^/]+)\/([^/]+)$/.exec(s);
  let value: number | null;
  if (fraction) {
    const numerator = decimal(fraction[1]);
    const denominator = decimal(fraction[2]);
    if (numerator === null || denominator === null || denominator === 0) {
      return null;
    }
    value = numerator / denominator;
  } else {
    value = decimal(s);
  }

  if (value === null) return null;
  return percent ? value / 100 : value;
}

// "2.566" is a decimal to a machine, whatever it would be to a teacher.
const machineDecimal = (text: string) =>
  /^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text) ? Number(text) : parseDecimal(text);

/** A number as a teacher writes it: comma for decimals, dot between thousands. */
export function parseNumber(raw: string): number | null {
  return parseWith(raw, parseDecimal);
}

/** A number in machine syntax, where a dot is the decimal point. */
export function parseMachineNumber(raw: string): number | null {
  return parseWith(raw, machineDecimal);
}

/**
 * What a model's machine value may mean, the machine reading first: it may still be written the
 * teacher's way, so whatever it is compared with decides.
 */
export function machineReadings(raw: string): number[] {
  return [...new Set([parseMachineNumber(raw), parseNumber(raw)])].filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
}

export function sameNumber(x: number, y: number, relTol = 1e-9): boolean {
  return Math.abs(x - y) <= relTol * Math.max(1, Math.abs(x), Math.abs(y));
}

/** A number as a teacher reads it, with the decimals it is written in. */
export interface WrittenNumber {
  value: number;
  decimals: number;
}

/**
 * Whether `computed` may be what is written: only a number written with decimals may be a
 * rounding, by half of its last one. A whole number or a fraction is exact.
 */
export function fitsWritten({ value, decimals }: WrittenNumber, computed: number) {
  const rounding = decimals > 0 ? 0.5 * 10 ** -decimals : 0;
  const residue = 1e-9 * Math.max(1, Math.abs(computed));
  return Math.abs(computed - value) <= rounding + residue;
}

export function numbersEquivalent(a: string, b: string, relTol = 1e-9): boolean {
  const x = parseNumber(a);
  const y = parseNumber(b);
  return x !== null && y !== null && sameNumber(x, y, relTol);
}
