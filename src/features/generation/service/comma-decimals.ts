// A model sometimes writes a decimal point in text students read. It is turned into the
// Indonesian comma where it can only be a decimal: three digits after the point are thousands.

const DISPLAYED = /_md$|^steps$|^key_points$/;
// Not part of a longer dotted number, and not a LaTeX length such as "0.5em".
const DECIMAL = /(?<![\d.,])(\d+)\.(\d{1,2}|\d{4,})(?!\d|\.\d|em|ex|pt|mu)/g;
// "Pukul 07.30" is a time.
const TIME = /(?:pukul|jam)\s*$/i;

const convert = (text: string) =>
  text.replace(DECIMAL, (found, whole: string, part: string, at: number) =>
    TIME.test(text.slice(0, at)) ? found : `${whole},${part}`,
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
