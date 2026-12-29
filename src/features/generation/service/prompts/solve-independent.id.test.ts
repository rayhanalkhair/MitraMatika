import { describe, expect, it } from "vitest";
import {
  buildSolveIndependentPrompt,
  buildSolveTwoTierPrompt,
  SOLVE_INDEPENDENT_PROMPT_VERSION,
  SOLVE_TWO_TIER_PROMPT_VERSION,
} from "./solve-independent.id";

describe("no forced pick", () => {
  const params = {
    questionStemMd: "Soal contoh",
    optionTexts_md: ["1", "2", "3", "4"] as [string, string, string, string],
    dataClass: "C0" as const,
  };

  it("lets the multiple-choice solver answer null when no option holds its answer", () => {
    const { prompt } = buildSolveIndependentPrompt(params);
    expect(prompt).toContain('"correctLabel": "A"|"B"|"C"|"D"|null');
    expect(prompt).toContain("jangan memilih pilihan yang paling mendekati");
    expect(SOLVE_INDEPENDENT_PROMPT_VERSION).toBe("solve-independent.id@2");
  });

  it("lets the two-tier solver answer null for the answer tier", () => {
    const { prompt } = buildSolveTwoTierPrompt({
      ...params,
      reasonTexts_md: ["a", "b", "c", "d"],
    });
    expect(prompt).toContain('"correctLabel": "A"|"B"|"C"|"D"|null');
    expect(prompt).toContain("jangan memilih pilihan yang paling mendekati");
    expect(SOLVE_TWO_TIER_PROMPT_VERSION).toBe("solve-two-tier.id@2");
  });
});

describe("buildSolveIndependentPrompt", () => {
  it("warns the model to double every backslash in LaTeX since the field is a JSON string value", () => {
    const { prompt } = buildSolveIndependentPrompt({
      questionStemMd: "Soal contoh",
      optionTexts_md: ["1", "2", "3", "4"],
      dataClass: "C0",
    });

    expect(prompt).toContain("nilai string JSON");
    // The correct (doubled-backslash) example the model should follow: two
    // literal backslash characters immediately before "frac".
    expect(prompt).toContain("\\\\frac{1}{2}");
    // The wrong (single-backslash) example shown for contrast: exactly one
    // literal backslash character before "frac", not doubled and not tripled.
    const singleBackslashExample = '"\\frac{1}{2}"';
    expect(prompt).toContain(singleBackslashExample);
  });
});

describe("literal line-break escapes (S-10)", () => {
  it("tells the model not to write a backslash-n outside formulas", () => {
    const { prompt } = buildSolveIndependentPrompt({
      questionStemMd: "Soal contoh",
      optionTexts_md: ["1", "2", "3", "4"],
      dataClass: "C0",
    });
    expect(prompt).toContain("Jangan menulis dua karakter \\n");
  });
});
