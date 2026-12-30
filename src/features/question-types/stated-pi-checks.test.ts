import { describe, expect, it } from "vitest";
import { checkMultipleChoice } from "./mc-checks";
import { asKeyed, piContext } from "./pi-context";
import { questionTypes } from "./registry";

const STEM = "Keliling lingkaran berjari-jari 2 cm adalah ... (gunakan π ≈ 3,14)";
const claim = {
  type: "numeric_eval" as const,
  expression: "2*pi*2",
  expected: "12.566370614359172",
};

const mc = (key: string, machine: string, claims: unknown[] = [claim]) => ({
  stem_md: STEM,
  options: [key, "6,28", "25,12", "3,14"].map((text_md, i) => ({
    label: "ABCD"[i] as "A",
    text_md,
  })),
  correctLabel: "A" as const,
  answer: { display_md: key, machine },
  explanation_md: "Hitung.",
  steps: ["Satu.", "Dua."],
  verification_claims: claims as never,
  metadata: { difficulty: "sedang" as const },
});

describe("the written key of a question that states pi", () => {
  it.each<[string, { value: number; decimals: number } | undefined]>([
    ["$78{,}54\\text{ cm}^2$", { value: 78.54, decimals: 2 }],
    ["12,56 cm", { value: 12.56, decimals: 2 }],
    ["44", { value: 44, decimals: 0 }],
    ["$25\\pi$ cm", undefined],
    ["25π cm", undefined],
  ])("reads %s", (text, expected) => {
    expect(piContext(mc(text, "1"))?.key).toEqual(expected);
  });

  it("is none for a question that states no value", () => {
    expect(piContext({ ...mc("12,56", "1"), stem_md: "Hitung." })).toBeUndefined();
  });

  it("is read from the stimulus too", () => {
    const question = { ...mc("12,56", "12.56"), stem_md: "Hitung." };
    expect(piContext(question, "Gunakan π = 22/7.")?.pi).toBe("22/7");
  });
});

describe("a structural check where a claim judges pi", () => {
  it.each<[string, string]>([
    ["12,56", "12.566370614359172"],
    ["12,57", "12.56"],
  ])("does not refuse the key %s beside %s", (key, machine) => {
    expect(checkMultipleChoice(mc(key, machine))).toEqual([]);
  });

  it("still does with no claim to judge it", () => {
    expect(checkMultipleChoice(mc("12,56", "12.566370614359172", []))).not.toEqual([]);
  });

  it("does not refuse a short answer either", () => {
    const question = {
      stem_md: STEM,
      answer: { display_md: "12,56 cm", machine: "12.566370614359172", unit: "cm" },
      accepted: ["12,56"],
      hitungan: false,
      explanation_md: "Hitung.",
      steps: ["Satu."],
      verification_claims: [claim],
      metadata: { difficulty: "sedang" as const },
    };
    expect(questionTypes.short_answer.structuralChecks(question as never)).toEqual([]);
  });
});

describe("the second solver's answer", () => {
  const context = piContext(mc("12,56", "12.56"));

  it.each(["12.566370614359172", "12.57", "12.56"])("takes %s as the key", (solver) => {
    expect(asKeyed(solver, context, "12.56")).toBe("12.56");
  });

  it("does not take the value of the stated pi for a key from the full pi", () => {
    const wrong = piContext(mc("78,54", "78.54"));
    expect(asKeyed("78.5", wrong, "78.54")).toBe("78.5");
  });
});
