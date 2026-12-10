// Whether two ways of writing a short answer mean the same value: numbers (Indonesian formats,
// fractions, percent, with a unit) and plain expressions. It says "different" only when proven.
import { parse } from "mathjs";
import { evaluateClaim, numbersEquivalent } from "@/features/verification";
import { parseQuantity, type Quantity } from "./quantity";

export type ValueComparison = "equal" | "different" | "unknown";

const CONSTANTS = new Set(["pi", "e"]);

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

function plainExpression(text: string): string {
  return text.replace(/\$/g, "").replace(/−/g, "-").trim();
}

function compareExpressions(a: string, b: string): ValueComparison {
  const left = plainExpression(a);
  const right = plainExpression(b);
  const first = variablesOf(left);
  const second = variablesOf(right);
  if (first === null || second === null) return "unknown";
  const { status } = evaluateClaim({
    type: "expression_equivalent",
    a: left,
    b: right,
    variables: [...new Set([...first, ...second])],
  });
  return status === "pass" ? "equal" : status === "fail" ? "different" : "unknown";
}

// Decimals written in the text ("7,33" has 2). Thousands separators are not decimals.
function decimals(text: string): number {
  if (/\d{1,3}(\.\d{3})+(?!\d)/.test(text) && !text.includes(",")) return 0;
  return /\d[.,](\d+)/.exec(text)?.[1].length ?? 0;
}

// Equal, or one is the other rounded to at least two decimals ("7,33" for 7.330382858).
function closeNumbers(x: number, y: number, a: string, b: string): boolean {
  if (numbersEquivalent(String(x), String(y))) return true;
  const places = Math.min(decimals(a), decimals(b));
  return (
    places >= 2 &&
    decimals(a) !== decimals(b) &&
    Math.abs(x - y) <= 0.5 * 10 ** -places + 1e-12
  );
}

function compareQuantities(
  x: Quantity,
  y: Quantity,
  a: string,
  b: string,
): ValueComparison {
  // "25%" is 0.25, and is also what "25" means when the question asks for a percentage.
  const percent = (x.unit === "%") !== (y.unit === "%");
  const units = percent
    ? [x.unit, y.unit].every((unit) => unit === "" || unit === "%")
    : x.unit === "" || y.unit === "" || x.unit === y.unit;
  const same =
    closeNumbers(x.value, y.value, a, b) ||
    (percent &&
      numbersEquivalent(
        String(x.unit === "%" ? x.value * 100 : x.value),
        String(y.unit === "%" ? y.value * 100 : y.value),
      ));
  if (!units) return "unknown";
  return same ? "equal" : "different";
}

export function compareValues(a: string, b: string): ValueComparison {
  const x = parseQuantity(a);
  const y = parseQuantity(b);
  if (x && y) return compareQuantities(x, y, a, b);
  return compareExpressions(a, b);
}

/** Whether a machine answer is a value the app can work with: a number or an expression. */
export function isEvaluable(machine: string): boolean {
  return (
    parseQuantity(machine) !== null || compareExpressions(machine, machine) === "equal"
  );
}

/** The machine form of an answer a teacher typed: its number, else the text without math marks. */
export function machineValueOf(display: string): string {
  const quantity = parseQuantity(display);
  return quantity ? String(quantity.value) : plainExpression(display);
}
