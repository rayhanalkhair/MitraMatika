import { describe, expect, it } from "vitest";
import type { AnswerRules } from "@/lib/answer-rules";
import {
  toAnswerRules,
  toAnswerRulesValue,
  type AnswerRulesValue,
} from "./answer-rules-form";

const blank: AnswerRulesValue = {
  kind: "none",
  places: 2,
  amount: "",
  unit: "required",
};

const RULES: [AnswerRules, Partial<AnswerRulesValue>][] = [
  [{ exactness: { kind: "exact" }, unit: "required" }, { kind: "exact" }],
  [
    { exactness: { kind: "round", places: 0 }, unit: "optional" },
    { kind: "round", places: 0, unit: "optional" },
  ],
  [
    { exactness: { kind: "tolerance", amount: "0.5" }, unit: "required" },
    { kind: "tolerance", amount: "0,5" },
  ],
  [
    { exactness: { kind: "tolerance", amount: "1000" }, unit: "optional" },
    { kind: "tolerance", amount: "1000", unit: "optional" },
  ],
  [
    { exactness: { kind: "tolerance", amount: "1.000" }, unit: "required" },
    { kind: "tolerance", amount: "1,000" },
  ],
];

describe("a rule as form state", () => {
  it("starts empty without a rule", () => {
    expect(toAnswerRulesValue(null)).toEqual(blank);
  });

  it.each(RULES)("shows %o and gives it back", (rules, shown) => {
    const value = toAnswerRulesValue(rules);
    expect(value).toEqual({ ...blank, ...shown });
    expect(toAnswerRules(value)).toEqual(rules);
  });

  it("gives no rule for the choice of none, whatever was filled in", () => {
    expect(toAnswerRules({ ...blank, amount: "abc" })).toBeNull();
  });

  it("reads the typed amount, only under a tolerance", () => {
    expect(toAnswerRules({ ...blank, kind: "tolerance", amount: " 0.25 " })).toEqual({
      exactness: { kind: "tolerance", amount: "0.25" },
      unit: "required",
    });
    expect(toAnswerRules({ ...blank, kind: "exact", amount: "abc" })).toEqual({
      exactness: { kind: "exact" },
      unit: "required",
    });
  });

  it.each(["", "0", "abc"])("says the amount %j is not valid", (amount) => {
    expect(toAnswerRules({ ...blank, kind: "tolerance", amount })).toBe("invalidAmount");
  });
});
