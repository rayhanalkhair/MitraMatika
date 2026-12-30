import { describe, expect, it } from "vitest";
import { checkMultipleChoice, sameValue } from "./mc-checks";
import { compareValues, isEvaluable } from "./short-answer-value";

const question = (texts: string[], machine: string) => ({
  stem_md: "Berapa?",
  options: texts.map((text_md, i) => ({ label: "ABCD"[i] as "A", text_md })),
  correctLabel: "A" as const,
  answer: { display_md: texts[0], machine },
  explanation_md: "Hitung.",
  steps: ["Satu.", "Dua."],
  verification_claims: [],
  metadata: { difficulty: "sedang" as const },
});

const codes = (texts: string[], machine: string) =>
  checkMultipleChoice(question(texts, machine)).map((finding) => finding.code);

describe("a multiple choice key against a machine answer", () => {
  it.each<[string, string]>([
    ["2,566", "2.566"],
    ["2,57", "2.566"],
    ["$2{,}566$", "2.566"],
    ["1,125", "1.125"],
    ["-1,13", "-1.125"],
    ["12.000", "12.000"],
    ["12.000", "12000"],
  ])("accepts the key %s for %s", (key, machine) => {
    expect(codes([key, "3", "4", "5"], machine)).toEqual([]);
  });

  it("still finds a key that is another number", () => {
    expect(codes(["2,75", "3", "4", "5"], "2.566")).toContain("key_not_final_answer");
  });

  it("finds the option that holds the answer when another is marked", () => {
    expect(codes(["3", "2,566", "4", "5"], "2.566")).toContain("key_not_final_answer");
  });
});

describe("options that are computed", () => {
  it("tells 1,125 m from 1125 m", () => {
    expect(sameValue("1,125 m", "1125 m")).toBe(false);
  });
});

describe("a short answer against a machine value", () => {
  it.each<[string, string, "equal" | "different"]>([
    ["2,566", "2.566", "equal"],
    ["2,57", "2.566", "equal"],
    ["2.566", "2.566", "equal"],
    ["12.000", "12000", "equal"],
    ["12.000", "12.000", "equal"],
    ["0,5625", "1.125/2", "equal"],
    ["-1,125", "-1.125", "equal"],
    ["12,5%", "0.125", "equal"],
    ["2,75", "2.566", "different"],
    ["12.000", "12", "different"],
  ])("compares the written %s with %s: %s", (written, machine, verdict) => {
    expect(compareValues(written, machine, { b: "machine" })).toBe(verdict);
  });

  it("reads a fraction of machine numbers", () => {
    expect(isEvaluable("1.125/2")).toBe(true);
  });
});

describe("a machine value that may be two numbers", () => {
  it.each<[string[], string]>([
    // The key is 1,2; "1.200" is also the thousand another option holds.
    [["1,2", "1.200", "120", "12"], "1.200"],
    [["12", "12.000", "120", "1,2"], "12.000"],
    [["12", "12000", "120", "1,2"], "12.000"],
    [["1.200", "1,2", "120", "12"], "1.200"],
    [["1,125", "1125", "3", "4"], "1.125"],
  ])(
    "is a finding when another option holds one reading: %s for %s",
    (options, machine) => {
      expect(codes(options, machine)).toContain("key_not_final_answer");
    },
  );

  it.each<[string[], string]>([
    [["1.200", "1.300", "120", "12"], "1.200"],
    [["1.200", "1,5", "120", "12"], "1200"],
  ])("is none when no other option does: %s for %s", (options, machine) => {
    expect(codes(options, machine)).toEqual([]);
  });
});
