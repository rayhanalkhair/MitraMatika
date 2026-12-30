import type { ClaimResult } from "./claims";
import { compareAnswers } from "./compare-answers";
import { machineReadings } from "./number";

// Recorded with every verification run.
export const VERIFIER_VERSION = "p1-12.5";

export const CROSS_CHECK_DISAGREES =
  "Model penyelesai independen memilih jawaban berbeda.";

export type CrossCheckVerdict = "agree" | "disagree" | "unknown";

export type QuestionStatus =
  "terverifikasi" | "dicek_silang" | "belum_dapat_diverifikasi" | "ketidaksesuaian";

/** One of the results an option states, with the decimals it is written in. */
export interface StatedResult {
  value: number;
  decimals: number;
}

// A result written with decimals may be a rounding of the machine value; a whole one is exact.
// "2.566" is a decimal in machine syntax and a thousand as written: the option decides.
function isStated(machine: string, results: readonly StatedResult[]): boolean {
  return machineReadings(machine).some((value) =>
    results.some((result) => {
      const rounding = result.decimals > 0 ? 0.5 * 10 ** -result.decimals : 0;
      const residue = 1e-9 * Math.max(1, Math.abs(value));
      return Math.abs(value - result.value) <= rounding + residue;
    }),
  );
}

/**
 * The solver agrees when it chose the question's own key; the machine answers only rescue the case
 * where it named another option that holds the same value. A notation-only difference between two
 * non-numeric machine answers is therefore never a contradiction on its own.
 *
 * A solver that found no option holding its answer (`null`) disagrees, and so does one that
 * named the key while its own worked value is a different number (a forced pick of the nearest
 * option).
 *
 * A machine value that may be two numbers ("1.200") rescues nothing: another option never agrees.
 *
 * A keyed option that states several results (`questionResults`) is compared as a whole: the two
 * machine answers may name different ones of them, and another option is a contradiction even when
 * it shares the one they name.
 */
export function crossCheckVerdict(input: {
  solverLabel: string | null;
  solverMachine: string;
  questionLabel: string;
  questionMachine: string;
  questionResults?: readonly StatedResult[];
}): CrossCheckVerdict {
  if (input.solverLabel === null) return "disagree";
  const results = input.questionResults ?? [];
  const sameLabel = input.solverLabel === input.questionLabel;
  if (results.length > 1) {
    if (!sameLabel) return "disagree";
    if (
      isStated(input.solverMachine, results) &&
      isStated(input.questionMachine, results)
    ) {
      return "agree";
    }
  }
  const twoNumbers = [input.solverMachine, input.questionMachine].some(
    (machine) => machineReadings(machine).length > 1,
  );
  if (!sameLabel && twoNumbers) return "disagree";
  const values = compareAnswers(input.solverMachine, input.questionMachine, {
    a: "machine",
    b: "machine",
  });
  if (sameLabel) {
    const bothNumbers =
      machineReadings(input.solverMachine).length > 0 &&
      machineReadings(input.questionMachine).length > 0;
    return bothNumbers && values === "mismatch" ? "disagree" : "agree";
  }
  return values === "match" ? "agree" : "disagree";
}

/**
 * D-007 / ADR-0011: any contradiction (a failing claim or a disagreeing solver) is
 * `ketidaksesuaian`; otherwise deterministic coverage gives `terverifikasi`, the solver alone gives
 * `dicek_silang`, and neither gives `belum_dapat_diverifikasi`.
 */
export function decideStatus(
  claims: ClaimResult[],
  crossCheck: CrossCheckVerdict,
): { status: QuestionStatus; reasons: string[] } {
  const failed = claims.filter((claim) => claim.status === "fail");
  if (failed.length > 0) {
    return { status: "ketidaksesuaian", reasons: failed.map((claim) => claim.detail) };
  }
  if (crossCheck === "disagree") {
    return { status: "ketidaksesuaian", reasons: [CROSS_CHECK_DISAGREES] };
  }
  if (claims.some((claim) => claim.status === "pass")) {
    return { status: "terverifikasi", reasons: [] };
  }
  if (crossCheck === "agree") return { status: "dicek_silang", reasons: [] };
  return { status: "belum_dapat_diverifikasi", reasons: [] };
}
