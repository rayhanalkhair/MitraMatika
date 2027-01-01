// The solver's value of an isian singkat or uraian judged under the question's answer rule.
import { describe, expect, it } from "vitest";
import type { AnswerRules } from "@/lib/answer-rules";
import { claimResultsOf, crossCheckVersion, writtenVerdict } from "./cross-check";
import type { CurrentVersion } from "./verify-persist";

const round1: AnswerRules = {
  exactness: { kind: "round", places: 1 },
  unit: "required",
};

function versionOf({
  type = "short_answer",
  machine = "22/3",
  rules = null,
  unit = null,
}: {
  type?: "short_answer" | "essay";
  machine?: string;
  rules?: AnswerRules | null;
  unit?: string | null;
} = {}): CurrentVersion {
  return {
    type,
    stemMd: "Berapa hasil 22 : 3?",
    figure: null,
    stimulus: null,
    parts: { accepted: [], unit, hitungan: false, key_points: [] },
    options: [],
    answer: { display_md: machine, machine },
    claims: [{ type: "numeric_eval", expression: "22/3", expected: "7.4" }],
    answerRules: rules,
  } as unknown as CurrentVersion;
}

const gatewayOf = (machine: string) =>
  ({
    generate: () =>
      Promise.resolve({
        provider: "x",
        model: "y",
        value: { answer: { display_md: machine, machine } },
      }),
  }) as never;

const solved = async (solver: string, version: CurrentVersion) =>
  (await crossCheckVersion(gatewayOf(solver), version, { dataClass: "C0" })).verdict;

describe("the solver's value under the answer rule", () => {
  it.each(["short_answer", "essay"] as const)(
    "agrees for %s when both round the same",
    async (type) => {
      const ruled = versionOf({ type, rules: round1 });
      expect(await solved("7.3", ruled)).toBe("agree");
      expect(await solved("7.33", ruled)).toBe("agree");
      expect(await solved("7.4", ruled)).toBe("disagree");
      expect(await solved("7.3", versionOf({ type }))).toBe("disagree");
    },
  );

  it("keeps what agrees without the rule", async () => {
    const version = versionOf({ machine: "7.35", rules: round1 });
    expect(await solved("7.349999", version)).toBe("agree");
  });

  it("is not widened by a tolerance or an exact rule", async () => {
    const tolerance: AnswerRules = {
      exactness: { kind: "tolerance", amount: "0.5" },
      unit: "required",
    };
    const exact: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };
    for (const rules of [tolerance, exact]) {
      expect(await solved("7.5", versionOf({ machine: "7.3", rules }))).toBe("disagree");
    }
  });

  it("does not round away a clash of units", () => {
    const version = versionOf({ rules: round1, unit: "cm" });
    expect(writtenVerdict("7.3 m", version)).toBe("unknown");
  });

  it("is worked out again for a changed rule, without the solver", () => {
    expect(writtenVerdict("7.3", versionOf(), round1)).toBe("agree");
    expect(writtenVerdict("7.3", versionOf({ rules: round1 }), null)).toBe("disagree");
  });

  it("leaves the claims as they are", () => {
    expect(claimResultsOf(versionOf({ rules: round1 }))[0].status).toBe("fail");
  });
});
