// The model writes machine values with a dot as the decimal point; a teacher writes thousands
// with it. A value that may be either is read the way its counterpart decides.
import { describe, expect, it } from "vitest";
import { evaluateClaim } from "./claims";
import { compareAnswers } from "./compare-answers";
import { crossCheckVerdict } from "./decide-status";
import { machineReadings, parseMachineNumber } from "./number";

describe("parseMachineNumber", () => {
  it.each<[string, number | null]>([
    ["2.566", 2.566],
    ["1.125", 1.125],
    ["12.000", 12],
    ["-2.566", -2.566],
    ["−1.125", -1.125],
    ["12.5%", 0.125],
    ["1.125/2", 0.5625],
    ["-3/4", -0.75],
    ["1.5625e19", 1.5625e19],
    // Written the other way, it is read the other way.
    ["2,566", 2.566],
    ["1.000,5", 1000.5],
    ["12.345.678", 12345678],
    ["x", null],
  ])("reads %s as %s", (raw, expected) => {
    expect(parseMachineNumber(raw)).toBe(expected);
  });

  it("offers the thousands reading beside the decimal one", () => {
    expect(machineReadings("2.566")).toEqual([2.566, 2566]);
    expect(machineReadings("2.5")).toEqual([2.5]);
    expect(machineReadings("x")).toEqual([]);
  });
});

describe("machine values in comparisons", () => {
  it.each<[string, string, "match" | "mismatch"]>([
    ["2,566", "2.566", "match"],
    ["2566", "2.566", "match"],
    ["2.566", "2.566", "match"],
    ["12.000", "12000", "match"],
    ["12.000", "12", "mismatch"],
    ["1,125", "1.125", "match"],
    ["-1,125", "-1.125", "match"],
    ["12,5%", "0.125", "match"],
    ["2,57", "2.566", "mismatch"],
  ])("compares the written %s with the machine %s: %s", (written, machine, verdict) => {
    expect(compareAnswers(written, machine, { b: "machine" })).toBe(verdict);
  });

  it.each<[string, string, "agree" | "disagree"]>([
    ["2.566", "2.566", "agree"],
    ["2.566", "2,566", "agree"],
    ["1.125", "1125/1000", "agree"],
    ["2.566", "2.57", "disagree"],
    ["-1.125", "1.125", "disagree"],
  ])("cross-checks the solver's %s against %s: %s", (solver, answer, verdict) => {
    expect(
      crossCheckVerdict({
        solverLabel: "A",
        solverMachine: solver,
        questionLabel: "A",
        questionMachine: answer,
      }),
    ).toBe(verdict);
  });

  it.each<[string, string, "pass" | "fail"]>([
    ["1283/500", "2.566", "pass"],
    ["2566", "2.566", "pass"],
    ["9/8", "1.125", "pass"],
    ["-9/8", "-1.125", "pass"],
    ["1/8", "12.5%", "pass"],
    ["2.57", "2.566", "fail"],
  ])("checks %s against the expected %s: %s", (expression, expected, status) => {
    expect(evaluateClaim({ type: "numeric_eval", expression, expected }).status).toBe(
      status,
    );
  });

  it("puts a machine solution into its equation as a decimal", () => {
    const claim = {
      type: "equation_solution" as const,
      equation: "1000*x = 1125",
      variable: "x",
      solutions: ["1.125"],
    };
    expect(evaluateClaim(claim).status).toBe("pass");
    expect(evaluateClaim({ ...claim, solutions: ["1.126"] }).status).toBe("fail");
  });

  it("matches a marked option to the machine answer of a choice claim", () => {
    const claim = {
      type: "choice_matches_answer" as const,
      options: ["2,566", "25,66"],
      markedIndex: 0,
      answer: "2.566",
    };
    expect(evaluateClaim(claim).status).toBe("pass");
  });
});

describe("a cross-check across different options", () => {
  it.each<[string, string]>([
    ["1.2", "1.200"],
    ["1200", "1.200"],
    ["1.200", "1,2"],
    ["12", "12.000"],
  ])("never agrees on a value with two readings: %s against %s", (solver, answer) => {
    expect(
      crossCheckVerdict({
        solverLabel: "B",
        solverMachine: solver,
        questionLabel: "A",
        questionMachine: answer,
      }),
    ).toBe("disagree");
  });
});
