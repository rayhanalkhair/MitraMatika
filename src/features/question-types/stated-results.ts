// The separate results an option states ("Jarak 36 m; kawat kedua 39 m"). A machine answer holds
// one value, so two solvers of such a question may each report a different one of them.
import type { StatedResult } from "@/features/verification";
import { MAX_VALUE_LENGTH, parseQuantity, plain } from "./quantity";

const SEPARATOR = /;|,\s|\s(?:dan|atau)\s/i;
// The words or variable that name a result: "kawat kedua ", "L = ".
const NAME = /^(?:\p{L}+(?:\s*[=:]\s*|\s+))+/u;
// "20 anak tangga": a number that counts something, not a unit parseQuantity knows.
const COUNTED = /^(\d(?:[\d.,]*\d)?)(?:\s+\p{L}{2,})+$/u;

/** Every result in the option, or none when it states only one or a part is not plainly one. */
export function statedResults(text: string): StatedResult[] {
  if (text.length > MAX_VALUE_LENGTH) return [];
  const parts = plain(text).split(SEPARATOR);
  if (parts.length < 2) return [];
  const results: StatedResult[] = [];
  for (const part of parts) {
    const written = part.trim().replace(NAME, "");
    const quantity = parseQuantity(COUNTED.exec(written)?.[1] ?? written);
    if (quantity === null) return [];
    const places = /\d,(\d+)/.exec(written)?.[1].length ?? 0;
    // A percentage is held as a fraction: two more places.
    const decimals = quantity.unit === "%" ? places + 2 : places;
    results.push({ value: quantity.value, decimals });
  }
  return results;
}
