// An option that is one number with an optional unit ("1/2", "$24\text{ cm}^2$", "Rp12.000"), so
// options can be compared and ordered by value. Anything else (words, expressions, mixed numbers,
// variables) is null: it is never guessed.
import { parseNumber } from "@/features/verification";

export interface Quantity {
  value: number;
  /** Normalised unit, "" for a plain number. Only equal units may be compared. */
  unit: string;
}

// The longest text read as a value: an option's own limit. It also bounds the patterns below,
// which run on model output.
export const MAX_VALUE_LENGTH = 300;

// LaTeX and typography that do not change the value or the unit.
export function plain(text: string): string {
  return (
    text
      .replace(/\s+/g, " ")
      .replace(/\$|\\[()[\]]/g, "")
      .replace(/\\(?:text|mathrm|textrm)\s*\{([^{}]*)\}/g, " $1 ")
      // The space keeps "1\frac{1}{2}" a mixed number, not "11/2".
      .replace(
        /\\[dt]?frac ?\{([^{}]*)\} ?\{([^{}]*)\}/g,
        (_, top: string, bottom: string) => ` ${top.trim()}/${bottom.trim()}`,
      )
      .replace(/\\(?:left|right)\b/g, "")
      .replace(/\\[,;:! ]|~/g, " ")
      .replace(/\\%/g, "%")
      .replace(/\^\s*\{?\s*\\circ\s*\}?|\\circ/g, "°")
      .replace(/\\pi\b/g, "π")
      .replace(/\s*\^\s*\{?\s*([23])\s*\}?/g, "^$1")
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/−/g, "-")
      .replace(/\s+/g, " ")
      .trim()
  );
}

// currency, number (it ends in a digit, so a trailing ",-" is not part of it), unit.
const PARTS = /^(Rp\.?\s*)?(-?\s*\d(?:[\d.,]*\d)?(?:\/\d(?:[\d.,]*\d)?)?)(?:,-)?(.*)$/i;
const WORD = String.raw`[A-Za-z]+(?:\^[23])?`;
const UNIT = new RegExp(String.raw`^(?:%|°C?|π)?(?:${WORD}(?:/${WORD})?)?$`);
// One letter is a unit only for metre, gram and litre; any other is a variable.
const VARIABLE = /(?:^|[π/])(?![mgl](?:\^|\/|$))[a-z](?:\^|\/|$)/i;

export function parseQuantity(text: string): Quantity | null {
  if (text.length > MAX_VALUE_LENGTH) return null;
  const match = PARTS.exec(plain(text));
  if (!match) return null;
  const [, currency, number, rest] = match;
  const raw = rest.trim();
  // "1 1/2" is a mixed number and "2 + 3" a sum, not a number with a unit.
  const unit = raw.replace(/\s+/g, "");
  if (!UNIT.test(unit) || /[A-Za-z]\s+[A-Za-z]/.test(raw) || VARIABLE.test(unit)) {
    return null;
  }
  const value = parseNumber(number);
  if (value === null) return null;
  return {
    value: unit === "%" ? value / 100 : value,
    unit: `${currency ? "rp" : ""}${unit}`,
  };
}
