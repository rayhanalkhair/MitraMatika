// A model sometimes writes a decimal point in text students read. Inside a formula, where the
// number stands alone, it is turned into the Indonesian comma. Anything less certain stays as
// written: a wrong comma changes what a question says.

const DISPLAYED = /_md$|^steps$|^key_points$/;
const FORMULA = /\$\$[\s\S]+?\$\$|(?<!\\)\$(?:\\[\s\S]|[^$\\\n])+\$/g;
// A comma or semicolon that separates: a point, set, list or interval. "{,}" is a decimal comma
// and "\," a space.
const SEPARATOR = /(?<!\\)[,;]/;
// Three digits after a point are thousands. Not after a letter (a command such as \times is no
// letter here) or inside a longer dotted number, and not a LaTeX length.
const DECIMAL =
  /(?<![\d.])(?<!(?<![\\A-Za-z])[A-Za-z]+)(\d+)\.(\d{1,2}|\d{4,})(?!\d|\.\d|\s*(?:cm|mm|in|em|ex|pt|mu)(?![A-Za-z]))/g;

const convert = (text: string) =>
  text.replace(FORMULA, (formula) =>
    SEPARATOR.test(formula.replace(/\{,\}/g, ""))
      ? formula
      : formula.replace(DECIMAL, "$1{,}$2"),
  );

/** A model's answer with its displayed fields converted; machine values and claims stay. */
export function commaDecimals(raw: unknown, displayed = false): unknown {
  if (typeof raw === "string") return displayed ? convert(raw) : raw;
  if (Array.isArray(raw)) return raw.map((item) => commaDecimals(item, displayed));
  if (typeof raw !== "object" || raw === null) return raw;
  return Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [
      key,
      key === "verification_claims" ? value : commaDecimals(value, DISPLAYED.test(key)),
    ]),
  );
}
