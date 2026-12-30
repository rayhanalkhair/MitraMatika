import { parse, type MathNode } from "mathjs";
import { compareAnswers } from "./compare-answers";
import { machineReadings, parseNumber } from "./number";
import {
  fitsAt,
  fitsFromFullPi,
  toFullPi,
  usesPi,
  withPi,
  type PiContext,
} from "./stated-pi";

export type Claim =
  | { type: "numeric_eval"; expression: string; expected: string }
  | { type: "expression_equivalent"; a: string; b: string; variables: string[] }
  | {
      type: "equation_solution";
      equation: string;
      variable: string;
      solutions: string[];
    }
  | {
      type: "choice_matches_answer";
      options: string[];
      markedIndex: number;
      answer: string;
    }
  // One statement (or option) of a PG kompleks: its key, and the computation behind it when
  // there is one. Without `expression` and `value` the statement cannot be checked by machine.
  | {
      type: "statement_truth";
      index: number;
      truth: boolean;
      expression?: string;
      value?: string;
      relation?: StatementRelation;
      variables?: string[];
    };

export const STATEMENT_RELATIONS = ["=", "!=", "<", ">", "<=", ">="] as const;
export type StatementRelation = (typeof STATEMENT_RELATIONS)[number];

export interface ClaimResult {
  claim: Claim;
  status: "pass" | "fail" | "unsupported";
  detail: string;
}

class UnsupportedError extends Error {}

const N_SAMPLES = 24;
const MIN_VALID_SAMPLES = 4;

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_EXPRESSION_LENGTH = 200;
const ALLOWED_CONSTANTS = ["pi", "e"];
const ALLOWED_FUNCTIONS = new Set([
  "sqrt",
  "cbrt",
  "abs",
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "log",
  "log10",
  "log2",
  "exp",
  "floor",
  "ceil",
  "round",
  "min",
  "max",
  "pow",
  "nthRoot",
  "mod",
  "gcd",
  "lcm",
  "factorial",
]);
const ALLOWED_OPERATORS = new Set(["+", "-", "*", "/", "^", "%"]);

function reject(what: string): never {
  throw new UnsupportedError(`${what} tidak diizinkan dalam ekspresi.`);
}

function checkNode(node: MathNode, allowedNames: Set<string>): void {
  switch (node.type) {
    case "ConstantNode":
      if (typeof (node as unknown as { value: unknown }).value !== "number") {
        reject("Konstanta non-numerik");
      }
      return;
    case "SymbolNode": {
      const name = (node as unknown as { name: string }).name;
      if (!allowedNames.has(name)) reject(`Simbol "${name}"`);
      return;
    }
    case "ParenthesisNode":
      checkNode((node as unknown as { content: MathNode }).content, allowedNames);
      return;
    case "OperatorNode": {
      const op = node as unknown as { op: string; args: MathNode[] };
      if (!ALLOWED_OPERATORS.has(op.op)) reject(`Operator "${op.op}"`);
      op.args.forEach((arg) => {
        checkNode(arg, allowedNames);
      });
      return;
    }
    case "FunctionNode": {
      const fn = node as unknown as { fn: MathNode; args: MathNode[] };
      const callee = fn.fn as unknown as { type: string; name?: string };
      if (
        callee.type !== "SymbolNode" ||
        callee.name === undefined ||
        !ALLOWED_FUNCTIONS.has(callee.name)
      ) {
        reject(`Fungsi "${callee.name ?? "?"}"`);
      }
      fn.args.forEach((arg) => {
        checkNode(arg, allowedNames);
      });
      return;
    }
    case "AssignmentNode":
    case "FunctionAssignmentNode":
      throw new UnsupportedError("Penugasan tidak diizinkan dalam ekspresi.");
    default:
      reject(`Bentuk ekspresi ${node.type}`);
  }
}

function safeParse(expression: string, allowedVariables: string[] = []): MathNode {
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new UnsupportedError("Ekspresi terlalu panjang.");
  }
  let node: MathNode;
  try {
    node = parse(expression);
  } catch {
    throw new UnsupportedError(`Ekspresi tidak dapat dibaca: ${expression}`);
  }
  checkNode(node, new Set([...ALLOWED_CONSTANTS, ...allowedVariables]));
  return node;
}

function evalNumber(node: MathNode, scope: Record<string, number> = {}): number {
  let value: unknown;
  try {
    value = node.evaluate(scope);
  } catch (error) {
    throw new UnsupportedError(
      error instanceof Error ? error.message : "Ekspresi gagal dihitung.",
    );
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new UnsupportedError("Hasil bukan bilangan riil yang terhingga.");
  }
  return value;
}

function close(x: number, y: number, relTol = 1e-9): boolean {
  return Math.abs(x - y) <= relTol * Math.max(1, Math.abs(x), Math.abs(y));
}

// A claim under the value of pi the question states: null when its key says nothing about it.
function judgedByKey(
  claim: Extract<Claim, { type: "numeric_eval" }>,
  { pi, key, machine }: PiContext,
): Omit<ClaimResult, "claim"> & { claim?: Claim } {
  const stated = evalNumber(safeParse(withPi(claim.expression, pi)));
  if (key && usesPi(claim.expression)) {
    // Written with 3.14 the expression is already the stated value; by name it is the full one.
    const named = withPi(claim.expression, pi) !== claim.expression;
    const full = named ? evalNumber(safeParse(claim.expression)) : toFullPi(stated, pi);
    if (fitsAt(key, stated)) {
      return {
        status: "pass",
        detail: `${claim.expression} dengan π ≈ ${pi} cocok dengan kunci.`,
        claim: { ...claim, expected: machine ?? claim.expected },
      };
    }
    if (fitsAt(key, full)) {
      return {
        status: "fail",
        detail: `Kunci dihitung dengan π penuh, padahal soal memakai π ≈ ${pi}.`,
      };
    }
  }
  if (machineReadings(claim.expected).some((reading) => close(stated, reading))) {
    return { status: "pass", detail: `${claim.expression} = ${String(stated)}` };
  }
  return evaluateNumericEval(claim);
}

// The claim as it reads with the stated value in place of pi.
function withStatedPi(claim: Claim, { pi }: PiContext): Claim {
  switch (claim.type) {
    case "expression_equivalent":
      return { ...claim, a: withPi(claim.a, pi), b: withPi(claim.b, pi) };
    case "equation_solution":
      return { ...claim, equation: withPi(claim.equation, pi) };
    case "statement_truth":
      return {
        ...claim,
        ...(claim.expression === undefined
          ? {}
          : { expression: withPi(claim.expression, pi) }),
        ...(claim.value === undefined ? {} : { value: withPi(claim.value, pi) }),
      };
    default:
      return claim;
  }
}

function evaluateNumericEval(claim: Extract<Claim, { type: "numeric_eval" }>) {
  const expected = machineReadings(claim.expected);
  if (expected.length === 0) {
    throw new UnsupportedError(`Nilai yang diharapkan bukan bilangan: ${claim.expected}`);
  }
  const value = evalNumber(safeParse(claim.expression));
  return expected.some((reading) => close(value, reading))
    ? { status: "pass" as const, detail: `${claim.expression} = ${String(value)}` }
    : {
        status: "fail" as const,
        detail: `${claim.expression} = ${String(value)}, bukan ${claim.expected}`,
      };
}

function evaluateEquivalent(claim: Extract<Claim, { type: "expression_equivalent" }>) {
  const a = safeParse(claim.a, claim.variables).compile();
  const b = safeParse(claim.b, claim.variables).compile();
  let valid = 0;
  const seed = fnv1a(`${claim.a}|${claim.b}|${claim.variables.join(",")}`);
  const random = mulberry32(seed);
  for (let point = 0; point < N_SAMPLES; point += 1) {
    const scope: Record<string, number> = {};
    for (const name of claim.variables) {
      scope[name] = point % 2 === 0 ? -10 + 20 * random() : 0.1 + 9.9 * random();
    }
    let x: unknown;
    let y: unknown;
    try {
      x = a.evaluate(scope);
      y = b.evaluate(scope);
    } catch {
      continue;
    }
    if (
      typeof x !== "number" ||
      typeof y !== "number" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y)
    ) {
      continue;
    }
    valid += 1;
    if (!close(x, y, 1e-8)) {
      return {
        status: "fail" as const,
        detail: `Berbeda pada ${JSON.stringify(scope)}: ${String(x)} vs ${String(y)}`,
      };
    }
  }
  if (valid < MIN_VALID_SAMPLES) {
    throw new UnsupportedError("Titik uji yang valid terlalu sedikit.");
  }
  return {
    status: "pass" as const,
    detail: `Sama pada ${String(valid)} titik uji (seed ${String(seed)}).`,
  };
}

function evaluateEquationSolution(claim: Extract<Claim, { type: "equation_solution" }>) {
  const sides = claim.equation.split("=");
  if (sides.length !== 2) {
    throw new UnsupportedError("Persamaan harus memuat tepat satu tanda sama dengan.");
  }
  const lhsNode = safeParse(sides[0], [claim.variable]);
  const rhsNode = safeParse(sides[1], [claim.variable]);
  for (const raw of claim.solutions) {
    const readings = machineReadings(raw);
    if (readings.length === 0) {
      throw new UnsupportedError(`Penyelesaian bukan bilangan: ${raw}`);
    }
    const tried = readings.map((solution) => {
      const scope = { [claim.variable]: solution };
      const lhs = evalNumber(lhsNode, scope);
      const rhs = evalNumber(rhsNode, scope);
      const holds = Math.abs(lhs - rhs) <= 1e-9 * Math.max(1, Math.abs(solution));
      return { lhs, rhs, holds };
    });
    if (!tried.some((attempt) => attempt.holds)) {
      const [{ lhs, rhs }] = tried;
      return {
        status: "fail" as const,
        detail: `${claim.variable} = ${raw} tidak memenuhi persamaan (${String(lhs)} vs ${String(rhs)}).`,
      };
    }
  }
  return { status: "pass" as const, detail: "Semua penyelesaian memenuhi persamaan." };
}

function evaluateChoice(
  claim: Extract<Claim, { type: "choice_matches_answer" }>,
  context?: PiContext,
) {
  const marked = claim.options.at(claim.markedIndex);
  if (marked === undefined) {
    return { status: "fail" as const, detail: "Indeks pilihan di luar rentang." };
  }
  const verdict = compareAnswers(marked, claim.answer, { b: "machine" });
  if (verdict === "incomparable") {
    throw new UnsupportedError(
      "Pilihan dan jawaban tidak dapat dibandingkan secara otomatis (satu berupa angka, satu bukan).",
    );
  }
  // An answer computed with the full pi still names the option rounded from the stated one.
  const key = context?.key;
  const byPi =
    context !== undefined &&
    key !== undefined &&
    machineReadings(claim.answer).some((v) => fitsFromFullPi(key, v, context.pi));
  return verdict === "match" || byPi
    ? { status: "pass" as const, detail: "Pilihan yang ditandai sama dengan jawaban." }
    : {
        status: "fail" as const,
        detail: `Pilihan yang ditandai (${marked}) tidak sama dengan jawaban (${claim.answer}).`,
      };
}

// Relative only: 2*10^-10 and 3*10^-10 are different numbers. The floor takes float residue.
function same(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(1e-15, 1e-9 * Math.max(Math.abs(a), Math.abs(b)));
}

// A value in machine syntax, where a dot is the decimal point; a comma or a percent sign marks the
// other way of writing it.
function statementValue(value: string): number {
  const written = /[,%]/.test(value) ? parseNumber(value) : null;
  return written ?? evalNumber(safeParse(value));
}

// A claimed value that is only the rounding of the computed one (or of 22/7 or 3.14 for pi): the
// numbers cannot say whether the statement means it.
function isRounding(
  computed: number,
  expression: string,
  value: string,
  claimed: number,
) {
  if (
    /\bpi\b/.test(expression) &&
    Math.abs(computed - claimed) <= 1e-3 * Math.abs(computed)
  ) {
    return true;
  }
  const decimals = /^-?\d+(?:[.,](\d+))?$/.exec(value.trim());
  if (!decimals || claimed === 0) return false;
  const places = (decimals[1] as string | undefined)?.length ?? 0;
  return Math.abs(computed - claimed) <= 0.5 * 10 ** -places;
}

function holdsNumerically(a: number, relation: StatementRelation, b: number): boolean {
  const equal = same(a, b);
  switch (relation) {
    case "=":
      return equal;
    case "!=":
      return !equal;
    case "<":
      return !equal && a < b;
    case ">":
      return !equal && a > b;
    case "<=":
      return equal || a < b;
    case ">=":
      return equal || a > b;
  }
}

function evaluateStatement(claim: Extract<Claim, { type: "statement_truth" }>) {
  const { expression, value, variables = [], relation = "=", truth } = claim;
  const name = `Pernyataan ${String(claim.index + 1)}`;
  if (expression === undefined || value === undefined) {
    throw new UnsupportedError(`${name} tidak dapat dihitung secara otomatis.`);
  }
  let holds: boolean;
  if (variables.length > 0) {
    if (relation !== "=" && relation !== "!=") {
      throw new UnsupportedError("Perbandingan bentuk aljabar tidak dapat dihitung.");
    }
    const equivalent = evaluateEquivalent({
      type: "expression_equivalent",
      a: expression,
      b: value,
      variables,
    });
    holds = (equivalent.status === "pass") === (relation === "=");
  } else {
    const right = statementValue(value);
    const left = evalNumber(safeParse(expression));
    const exact = relation !== "=" && relation !== "!=";
    if (!exact && !same(left, right) && isRounding(left, expression, value, right)) {
      throw new UnsupportedError(`${name} memakai nilai yang dibulatkan.`);
    }
    holds = holdsNumerically(left, relation, right);
  }
  const computed = `${expression} ${relation} ${value} ${holds ? "benar" : "salah"}`;
  return holds === truth
    ? { status: "pass" as const, detail: `${name}: ${computed}, sesuai kunci.` }
    : {
        status: "fail" as const,
        detail: `${name}: ${computed}, tetapi kunci menandainya ${truth ? "benar" : "salah"}.`,
      };
}

/** The value of a constant expression, under the same limits as a claim; null when it has none. */
export function evaluateNumber(expression: string): number | null {
  try {
    return evalNumber(safeParse(expression));
  } catch (error) {
    if (error instanceof UnsupportedError) return null;
    throw error;
  }
}

/** `context` when the question states the value of pi to use. */
export function evaluateClaim(claim: Claim, context?: PiContext): ClaimResult {
  try {
    const read = context ? withStatedPi(claim, context) : claim;
    switch (read.type) {
      case "numeric_eval":
        return context
          ? { claim, ...judgedByKey(read, context) }
          : { claim, ...evaluateNumericEval(read) };
      case "expression_equivalent":
        return { claim, ...evaluateEquivalent(read) };
      case "equation_solution":
        return { claim, ...evaluateEquationSolution(read) };
      case "choice_matches_answer":
        return { claim, ...evaluateChoice(read, context) };
      case "statement_truth":
        return { claim, ...evaluateStatement(read) };
    }
  } catch (error) {
    if (error instanceof UnsupportedError) {
      return { claim, status: "unsupported", detail: error.message };
    }
    throw error;
  }
}
