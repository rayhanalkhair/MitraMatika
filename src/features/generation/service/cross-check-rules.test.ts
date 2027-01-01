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
  display = machine,
  accepted = [],
  rules = null,
  unit = null,
}: {
  type?: "short_answer" | "essay";
  machine?: string;
  display?: string;
  accepted?: string[];
  rules?: AnswerRules | null;
  unit?: string | null;
} = {}): CurrentVersion {
  return {
    type,
    stemMd: "Berapa hasil 22 : 3?",
    figure: null,
    stimulus: null,
    parts: { accepted, unit, hitungan: false, key_points: [] },
    options: [],
    answer: { display_md: display, machine },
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

  const round = (places: 0 | 1 | 2): AnswerRules => ({
    exactness: { kind: "round", places },
    unit: "required",
  });

  it("rounds a percentage as it is written, not as a part of the whole", () => {
    const percent = (display: string, machine: string, places: 0 | 2) =>
      versionOf({ display, machine, rules: round(places), unit: "%" });
    for (const [solver, verdict] of [
      ["0.333", "agree"],
      ["33.3", "agree"],
      ["0.45", "disagree"],
      ["0.4", "disagree"],
    ] as const) {
      expect(writtenVerdict(solver, percent("33%", "0.33", 0)), solver).toBe(verdict);
      expect(writtenVerdict(solver, percent("33%", "1/3", 0)), solver).toBe(verdict);
    }
    expect(writtenVerdict("0.3349", percent("33,33%", "1/3", 2))).toBe("disagree");
    // A worked answer does not show the scale of its value.
    const essay = versionOf({
      type: "essay",
      machine: "1/3",
      rules: round(0),
      unit: "%",
    });
    expect(writtenVerdict("0.4", essay)).toBe("disagree");
    const worked = (display: string, machine: string) =>
      versionOf({ type: "essay", display, machine, rules: round(0) });
    expect(writtenVerdict("0.4", worked("Jadi peluangnya 33%.", "1/3"))).toBe("disagree");
    // A percentage on the way to another answer changes nothing.
    for (const display of [
      "Diskon 15%, jadi ia membayar Rp12.346.",
      "Jadi, ia membayar Rp12.346 setelah diskon 15%.",
    ]) {
      expect(writtenVerdict("12346", worked(display, "12345.6667"))).toBe("agree");
    }
  });

  it("does not agree on a value that only rounding makes nothing", () => {
    for (const type of ["short_answer", "essay"] as const) {
      const small = versionOf({ type, machine: "1/3", rules: round(0) });
      expect(writtenVerdict("0.25", small)).toBe("disagree");
    }
  });

  it("counts an accepted form only when it is the key's value", () => {
    const near: AnswerRules = {
      exactness: { kind: "tolerance", amount: "1" },
      unit: "required",
    };
    const version = versionOf({ machine: "8", accepted: ["7,5", "8,0"], rules: near });
    expect(writtenVerdict("7.5", version)).toBe("disagree");
    expect(writtenVerdict("8", version)).toBe("agree");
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
