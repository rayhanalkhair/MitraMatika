// Every formula must have the value the typed text has under school rules. The texts are built
// from parts whose value is known, in every pairing; a text that could be read two ways must
// stay as typed.
import { describe, expect, it } from "vitest";
import { withPlainMath } from "./plain-math";

const X = 1.7;

interface Operand {
  text: string;
  value: number;
  /** Cannot be read one way only. */
  unclear?: boolean;
  /** Factors written together, such as `2x`. */
  joined?: boolean;
  mixed?: boolean;
  /** The % or ° it ends in. */
  unit?: string;
  /** A power of 1 or -1: "x^1/2" is how x to the half gets typed. */
  unitPower?: boolean;
}

const ATOMS: [string, number][] = [
  ["2", 2],
  ["3", 3],
  ["x", X],
];
const SUFFIXES: [string, (v: number) => number][] = [
  ["", (v) => v],
  ["%", (v) => v / 100],
  ["°", (v) => (v * Math.PI) / 180],
  ["²", (v) => v ** 2],
  ["³", (v) => v ** 3],
  ["^2", (v) => v ** 2],
  ["^-1", (v) => v ** -1],
  ["^1", (v) => v],
];
const DOUBLED: [string, string][] = [
  ["%", "%"],
  ["%", "^2"],
  ["°", "²"],
  ["^2", "%"],
  ["²", "^2"],
  ["^2", "²"],
  ["²", "°"],
];

const OPERANDS: Operand[] = [];
for (const [atom, value] of ATOMS) {
  for (const [suffix, apply] of SUFFIXES) {
    const operand: Operand = {
      text: atom + suffix,
      value: apply(value),
      unit: suffix === "%" || suffix === "°" ? suffix : undefined,
      unitPower: suffix === "^1" || suffix === "^-1",
    };
    OPERANDS.push(operand, {
      ...operand,
      text: `-${operand.text}`,
      value: -operand.value,
    });
    for (const root of ["√", "sqrt("]) {
      const close = root === "√" ? "" : ")";
      OPERANDS.push({
        text: `${root}${atom}${close}${suffix}`,
        value: apply(Math.sqrt(value)),
        // "√4%" and "√x²" may take the suffix inside the root.
        unclear: root === "√" && suffix !== "",
        unit: operand.unit,
      });
    }
  }
  for (const [first, second] of DOUBLED) {
    OPERANDS.push({ text: atom + first + second, value: NaN, unclear: true });
  }
}
OPERANDS.push(
  { text: "(2+x)", value: 2 + X },
  { text: "(3%)", value: 0.03 },
  { text: "(2+x)^2", value: (2 + X) ** 2 },
  { text: "(2+x)%", value: (2 + X) / 100, unit: "%" },
  { text: "(3/2)", value: 1.5 },
  { text: "(-2)^2", value: 4 },
  { text: "2^x", value: 2 ** X },
  { text: "2^-x", value: 2 ** -X },
  { text: "x^(1/2)", value: Math.sqrt(X) },
  { text: "sqrt(2+x)", value: Math.sqrt(2 + X) },
  { text: "pi", value: Math.PI },
  { text: "--2", value: 2 },
  { text: "sqrt(2)x", value: Math.SQRT2 * X, joined: true },
  { text: "2√3", value: 2 * Math.sqrt(3), joined: true },
  { text: "(2+x)(3)", value: (2 + X) * 3, joined: true },
  { text: "2pi", value: 2 * Math.PI, joined: true },
  { text: "2x", value: 2 * X, joined: true },
  { text: "2(3)", value: 6, joined: true },
  { text: "2x^2", value: 2 * X ** 2, joined: true },
  { text: "3(x+1)", value: 3 * (X + 1), joined: true },
  { text: "2 1/3", value: 2 + 1 / 3, mixed: true },
  { text: "-2 1/3", value: -(2 + 1 / 3), mixed: true },
);

const OPERATORS = [
  "+",
  " + ",
  "-",
  " - ",
  "*",
  " * ",
  " × ",
  ":",
  " : ",
  " ÷ ",
  "/",
  " / ",
] as const;
type Operator = (typeof OPERATORS)[number];

const sign = (operator: Operator) => operator.trim();
const divides = (operator: Operator) => [":", "÷"].includes(sign(operator));

// The school value, or null when the text can be read two ways: a fraction binds tighter than
// × : ÷, which bind tighter than + and −.
function school(operands: Operand[], operators: Operator[]): number | null {
  if (operands.some((operand) => operand.unclear)) return null;
  for (const [i, operator] of operators.entries()) {
    const [left, right] = [operands[i], operands[i + 1]];
    if (divides(operator) && right.joined) return null;
    if (sign(operator) !== "/") continue;
    if (right.joined || right.mixed || left.mixed) return null;
    // "1/2%" can be read two ways; "90°/360°" and a share of a turn, "x/360°", cannot.
    const share = right.unit === "°" && left.text === "x";
    if (right.unit && right.unit !== left.unit && !share) return null;
    if (operator === "/" && left.unitPower) return null;
    if (i > 0 && sign(operators[i - 1]) === "/") return null;
    const before = operators[i - 1];
    // "12:3/4" may divide 12 by 3 first; spaces around ":" and none around "/" say otherwise.
    if (i > 0 && divides(before) && !(before !== before.trim() && operator === "/")) {
      return null;
    }
  }
  let values = operands.map((operand) => operand.value);
  let rest = operators.map(sign);
  const collapse = (
    signs: string[],
    apply: (operator: string, a: number, b: number) => number,
  ) => {
    const left = [values[0]];
    const kept: string[] = [];
    rest.forEach((operator, i) => {
      if (signs.includes(operator)) {
        left.push(apply(operator, left.pop() ?? NaN, values[i + 1]));
      } else {
        left.push(values[i + 1]);
        kept.push(operator);
      }
    });
    [values, rest] = [left, kept];
  };
  collapse(["/"], (_op, x, y) => x / y);
  collapse(["*", "×", ":", "÷"], (op, x, y) =>
    op === ":" || op === "÷" ? x / y : x * y,
  );
  collapse(["+", "-"], (op, x, y) => (op === "+" ? x + y : x - y));
  return values[0];
}

// The value of a formula as it is drawn.
function drawn(latex: string): number {
  const tokens =
    latex.match(/\\frac|\\sqrt|\\times|\\div|\\pi|\\%|\^\\circ|\d+|\\[a-z]+|\S/g) ?? [];
  let at = 0;
  const peek = () => tokens.at(at);
  const take = (expected?: string) => {
    const token = tokens.at(at++);
    if (token === undefined || (expected && token !== expected)) {
      throw new Error(`cannot read ${latex}`);
    }
    return token;
  };
  const group = (open: string, close: string) => {
    take(open);
    const value = sum();
    take(close);
    return value;
  };
  const primary = (): number => {
    const token = take();
    if (/^\d+$/.test(token)) return Number(token);
    if (token === "x") return X;
    if (token === "\\pi") return Math.PI;
    if (token === "\\sqrt") return Math.sqrt(group("{", "}"));
    if (token === "\\frac") return group("{", "}") / group("{", "}");
    if (token === "(") {
      const value = sum();
      take(")");
      return value;
    }
    throw new Error(`cannot read ${latex}`);
  };
  const power = () => {
    let value = primary();
    for (;;) {
      if (peek() === "\\%") value /= 100;
      else if (peek() === "^\\circ") value *= Math.PI / 180;
      else if (peek() === "^") {
        take();
        if (peek() === "{") value **= group("{", "}");
        else {
          const digits = take();
          value **= digits === "x" ? X : Number(digits[0]);
          if (digits.length > 1) throw new Error(`unbraced power in ${latex}`);
        }
        continue;
      } else return value;
      take();
    }
  };
  const juxtaposed = () => {
    const whole = /^\d+$/.test(peek() ?? "");
    let value = power();
    for (let first = true; ; first = false) {
      const next = peek();
      // A number before a fraction is a mixed number.
      if (first && whole && next === "\\frac") value += power();
      else if (next && /^(\d+|x|\\pi|\\sqrt|\\frac|\()$/.test(next)) value *= power();
      else return value;
    }
  };
  const signed = (): number => {
    if (peek() === "-") {
      take();
      return -signed();
    }
    if (peek() === "+") take();
    return juxtaposed();
  };
  const product = () => {
    let value = signed();
    for (;;) {
      if (peek() === "\\times") {
        take();
        value *= signed();
      } else if (peek() === ":" || peek() === "\\div") {
        take();
        value /= signed();
      } else return value;
    }
  };
  function sum(): number {
    let value = product();
    for (;;) {
      if (peek() === "+") {
        take();
        value += product();
      } else if (peek() === "-") {
        take();
        value -= product();
      } else return value;
    }
  }
  const value = sum();
  if (at !== tokens.length) throw new Error(`left over in ${latex}`);
  return value;
}

/** The texts that were read wrongly, a few of them: none is the only good answer. */
function wrong(cases: Iterable<[string, number | null]>) {
  const found: string[] = [];
  let converted = 0;
  for (const [text, expected] of cases) {
    const written = withPlainMath(text);
    if (written === text) continue;
    converted += 1;
    const formula = /^\$([^$]+)\$$/.exec(written)?.[1];
    let value: number | string = "partly converted";
    if (formula !== undefined) {
      try {
        value = drawn(formula);
      } catch (error) {
        value = String(error);
      }
    }
    const right =
      expected !== null &&
      typeof value === "number" &&
      Math.abs(value - expected) <= 1e-9 * Math.max(1, Math.abs(expected));
    if (!right)
      found.push(`${text} => ${written} (${String(value)} / ${String(expected)})`);
    if (found.length >= 15) break;
  }
  return { found, converted };
}

function* singles(): Iterable<[string, number | null]> {
  for (const a of OPERANDS) yield [a.text, school([a], [])];
}

function* pairs(): Iterable<[string, number | null]> {
  for (const a of OPERANDS) {
    for (const operator of OPERATORS) {
      for (const b of OPERANDS) {
        yield [a.text + operator + b.text, school([a, b], [operator])];
      }
    }
  }
}

const SHORT = [
  "2",
  "3",
  "x",
  "3%",
  "x^2",
  "-2",
  "pi",
  "2^x",
  "2x",
  "2 1/3",
  "√2",
  "(2+x)",
  "x^1",
];
const CHAINED: Operator[] = [" + ", "*", " * ", ":", " : ", " ÷ ", "/", " / "];

function* triples(): Iterable<[string, number | null]> {
  const some = SHORT.map((text) => {
    const operand = OPERANDS.find((candidate) => candidate.text === text);
    if (!operand) throw new Error(text);
    return operand;
  });
  for (const a of some) {
    for (const first of CHAINED) {
      for (const b of some) {
        for (const second of CHAINED) {
          for (const c of some) {
            yield [
              a.text + first + b.text + second + c.text,
              school([a, b, c], [first, second]),
            ];
          }
        }
      }
    }
  }
}

describe("the value of what is converted", () => {
  it.each([
    ["one part", singles],
    ["two parts", pairs],
    ["three parts", triples],
  ])(
    "is the value of what was typed, for %s",
    (_name, cases) => {
      const { found, converted } = wrong(cases());
      expect(found).toEqual([]);
      // The check says nothing if nothing is converted.
      expect(converted).toBeGreaterThan(30);
    },
    120_000,
  );

  it.each([
    "1/2%",
    "50/2°",
    "12:3/4",
    "6 : 2x^2",
    "x^1/2",
    "√4%",
    "2^2%",
    "x²^2",
    "6/2 1/3",
  ])("leaves %j as typed", (text) => {
    expect(withPlainMath(text)).toBe(text);
  });
});
