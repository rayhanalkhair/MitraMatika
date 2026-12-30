// A question may tell students which value of pi to use ("gunakan π ≈ 3,14"). That statement may
// only add a contradiction or take certainty away: what is verified without it is judged again,
// and nothing that cannot be read or judged ever counts as verified. The one thing it lets
// through is a computation that gives exactly the stated value's result.
import { evaluateClaim, evaluateNumber, type Claim, type ClaimResult } from "./claims";
import type { CrossCheckVerdict } from "./decide-status";
import { fitsWritten, machineReadings, sameNumber, type WrittenNumber } from "./number";

export type StatedPi = "3.14" | "22/7";

export interface PiContext {
  pi: StatedPi;
  /** The key, when it is one number that can be read for certain. */
  key?: WrittenNumber;
}

const VALUES: Record<StatedPi, number> = { "3.14": 3.14, "22/7": 22 / 7 };

const PI = String.raw`(?:\\pi(?![A-Za-z])|π|\bpi\b|\bphi\b)`;
const VALUE = String.raw`(3[.,]14(?!\d)|22\s*\/\s*7(?!\d))`;
const LINK = String.raw`(?:\s|\\approx|≈|=|:|,|\(|adalah|sebesar|yaitu|yakni|dengan|sama|kira|yang|dipakai|digunakan|dibulatkan|menjadi)*`;
const AFTER = new RegExp(
  `${PI}${LINK}${VALUE}((?:\\s*(?:atau|,|dan)\\s*${VALUE})?)`,
  "gi",
);
const BEFORE = new RegExp(
  `${VALUE}\\s*(?:sebagai|untuk)\\s*(?:nilai|pendekatan)?\\s*${PI}`,
  "gi",
);
// "Jangan gunakan π = 3,14" states no value to use.
const DENIED = /\b(?:jangan|tanpa|bukan|tidak)\b[^.;!?]*$/i;

const named = (value: string): StatedPi => (value.startsWith("22") ? "22/7" : "3.14");

/** The one value of pi the text tells students to use; null for none or for two. */
export function statedPi(text: string): StatedPi | null {
  const plain = text
    .replace(/\{([,.=])\}/g, "$1")
    .replace(/\\(?:text|mathrm)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\{\s*22\s*\\over\s*7\s*\}/g, "22/7")
    .replace(/\\[dt]?frac\s*\{\s*22\s*\}\s*\{\s*7\s*\}/g, "22/7")
    .replace(/\$|\\[,;:! ]|~/g, " ");
  const found = new Set<StatedPi>();
  for (const match of plain.matchAll(AFTER)) {
    if (DENIED.test(plain.slice(0, match.index))) continue;
    found.add(named(match[1]));
    const other = match[3] as string | undefined;
    if (other !== undefined) found.add(named(other));
  }
  for (const match of plain.matchAll(BEFORE)) {
    if (!DENIED.test(plain.slice(0, match.index))) found.add(named(match[1]));
  }
  return found.size === 1 ? [...found][0] : null;
}

const SYMBOL = /(?<![A-Za-z_])pi(?![A-Za-z_0-9])/g;
const LITERAL: Record<StatedPi, RegExp> = {
  "3.14": /(?<![\d.])3\.14(?!\d)/g,
  "22/7": /(?<![\d.])22\s*\/\s*7(?![\d.])/g,
};

// An expression as computed with the stated value, and with the full one.
const statedForm = (expression: string, pi: StatedPi) =>
  expression.replace(SYMBOL, `(${pi})`);
const fullForm = (expression: string, pi: StatedPi) =>
  expression.replace(LITERAL[pi], "pi");

const holdsPi = (expression: string, pi: StatedPi) =>
  statedForm(expression, pi) !== expression || fullForm(expression, pi) !== expression;

/** A number as written in Indonesian, for a detail the teacher reads. */
const shown = (value: number) => String(Number(value.toPrecision(10))).replace(".", ",");

type Numeric = Extract<
  Claim,
  { type: "numeric_eval" | "equation_solution" | "expression_equivalent" }
>;

const expressionsOf = (claim: Numeric) => {
  switch (claim.type) {
    case "numeric_eval":
      return [claim.expression];
    case "equation_solution":
      return [claim.equation];
    case "expression_equivalent":
      return [claim.a, claim.b];
  }
};

const inForm = (claim: Numeric, form: (expression: string) => string): Numeric => {
  switch (claim.type) {
    case "numeric_eval":
      return { ...claim, expression: form(claim.expression) };
    case "equation_solution":
      return { ...claim, equation: form(claim.equation) };
    case "expression_equivalent":
      return { ...claim, a: form(claim.a), b: form(claim.b) };
  }
};

/** What a computation gives with the stated value and, when it can be worked out, the full one. */
function quantitiesOf(
  claim: Numeric,
  pi: StatedPi,
): { stated: number[]; full: number | null } | null {
  if (claim.type === "equation_solution") {
    // Only a solution that satisfies the stated equation is a result with the stated value.
    const solved =
      evaluateClaim(inForm(claim, (e) => statedForm(e, pi))).status === "pass";
    return solved
      ? { stated: claim.solutions.flatMap(machineReadings), full: null }
      : null;
  }
  if (claim.type === "expression_equivalent" && claim.variables.length > 0) return null;
  const expression = claim.type === "numeric_eval" ? claim.expression : claim.a;
  const stated = evaluateNumber(statedForm(expression, pi));
  if (stated === null) return null;
  return { stated: [stated], full: evaluateNumber(fullForm(expression, pi)) };
}

// Whether the claim's arithmetic is right: as written, or by giving exactly the stated value's
// result. A claim that failed for any other reason stays failed.
function computes(claim: Numeric, base: ClaimResult, pi: StatedPi): boolean {
  if (base.status === "pass") return true;
  if (claim.type !== "numeric_eval") {
    return evaluateClaim(inForm(claim, (e) => statedForm(e, pi))).status === "pass";
  }
  const stated = evaluateNumber(statedForm(claim.expression, pi));
  return (
    stated !== null &&
    machineReadings(claim.expected).some((expected) => sameNumber(stated, expected))
  );
}

// A pass that is no evidence for the key is taken back; a failure stays.
const withoutProof = (base: ClaimResult, pi: StatedPi): ClaimResult =>
  base.status === "pass"
    ? {
        claim: base.claim,
        status: "unsupported",
        detail: `Klaim ini tidak membuktikan kunci dengan π ≈ ${pi.replace(".", ",")}.`,
      }
    : base;

function judgeNumeric(
  claim: Numeric,
  base: ClaimResult,
  { pi, key }: PiContext,
): ClaimResult {
  if (!expressionsOf(claim).some((e) => holdsPi(e, pi))) return withoutProof(base, pi);
  if (!computes(claim, base, pi)) return withoutProof(base, pi);
  const quantities = quantitiesOf(claim, pi);
  if (!key || !quantities) return { ...withoutProof(base, pi), status: "unsupported" };
  const value = pi.replace(".", ",");
  if (quantities.stated.some((stated) => fitsWritten(key, stated))) {
    return { claim, status: "pass", detail: `Kunci sesuai dengan π ≈ ${value}.` };
  }
  if (quantities.full !== null && fitsWritten(key, quantities.full)) {
    return {
      claim,
      status: "fail",
      detail: `Soal memakai π ≈ ${value}: hasilnya ${shown(quantities.stated[0])}, bukan seperti kunci.`,
    };
  }
  return { ...withoutProof(base, pi), status: "unsupported" };
}

// A statement's own number is what is judged, so there is no key to compare.
function judgeStatement(
  claim: Extract<Claim, { type: "statement_truth" }>,
  base: ClaimResult,
  pi: StatedPi,
): ClaimResult {
  const { expression, value } = claim;
  if (expression === undefined || value === undefined) return base;
  // A statement computed without pi cannot show which value its numbers came from.
  if (!holdsPi(expression, pi) && !holdsPi(value, pi)) return withoutProof(base, pi);
  const stated = {
    ...claim,
    expression: statedForm(expression, pi),
    value: statedForm(value, pi),
  };
  const judged = evaluateClaim(stated);
  if (base.status === "fail" && judged.status === "unsupported") return base;
  if (judged.status === "pass" && base.status !== "pass") {
    const [left, right] = [stated.expression, stated.value].map(evaluateNumber);
    if (left === null || right === null || !sameNumber(left, right)) return base;
  }
  return { ...judged, claim };
}

/** One claim's result; as it is without a stated value of pi. */
export function evaluateUnderPi(claim: Claim, context?: PiContext): ClaimResult {
  const base = evaluateClaim(claim);
  if (!context) return base;
  switch (claim.type) {
    // It compares the key with the model's own answer: no computation behind it.
    case "choice_matches_answer":
      return withoutProof(base, context.pi);
    case "statement_truth":
      return judgeStatement(claim, base, context.pi);
    case "numeric_eval":
    case "equation_solution":
    case "expression_equivalent":
      return judgeNumeric(claim, base, context);
  }
}

/**
 * The second solver's verdict under a stated value of pi. Its answer is read as it is: a value
 * that is not the key is a disagreement, unless it names the same option and is exactly the full-pi
 * value of a computation that proves the key with the stated one.
 */
export function solverUnderPi(
  verdict: CrossCheckVerdict,
  solver: { machine: string; sameOption: boolean },
  claims: readonly Claim[],
  context?: PiContext,
): CrossCheckVerdict {
  const key = context?.key;
  if (!context || !key) return verdict;
  const readings = machineReadings(solver.machine);
  if (readings.length === 0 || readings.some((v) => fitsWritten(key, v))) return verdict;
  const proven =
    solver.sameOption &&
    claims.some((claim) => {
      if (claim.type !== "numeric_eval" && claim.type !== "expression_equivalent") {
        return false;
      }
      if (evaluateUnderPi(claim, context).status !== "pass") return false;
      const full = quantitiesOf(claim, context.pi)?.full ?? null;
      return full !== null && readings.some((v) => sameNumber(v, full));
    });
  return proven ? "agree" : "disagree";
}

/**
 * Whether the machine value is the key computed with the other value of pi, and no rounding of
 * the key: what a structural check would refuse a question for, and pi alone explains.
 */
export function differOnlyByPi({ pi, key }: PiContext, machine: number): boolean {
  if (!key) return false;
  const rounding = 0.5 * 10 ** -key.decimals + 1e-9 * Math.max(1, Math.abs(machine));
  if (Math.abs(machine - key.value) <= rounding) return false;
  return [VALUES[pi] / Math.PI, Math.PI / VALUES[pi]].some((factor) =>
    fitsWritten(key, machine * factor),
  );
}
