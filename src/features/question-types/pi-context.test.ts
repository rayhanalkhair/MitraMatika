import { describe, expect, it } from "vitest";
import { piContext, refusingFindings } from "./pi-context";

const STEM = "Keliling lingkaran berjari-jari 2 cm adalah ... (gunakan π ≈ 3,14)";
const mc = (key: string, machine: string, stem = STEM) => ({
  stem_md: stem,
  options: [key, "6,28", "25,12", "3,14"].map((text_md, i) => ({
    label: "ABCD"[i] as "A",
    text_md,
    ...(i ? { mistake_md: "x" } : {}),
  })),
  correctLabel: "A" as const,
  answer: { display_md: key, machine },
  explanation_md: "Hitung.",
  steps: ["Satu.", "Dua."],
  verification_claims: [],
  metadata: { difficulty: "sedang" as const },
});

describe("the written key of a question that states pi", () => {
  it.each<[string, { value: number; decimals: number } | undefined]>([
    ["$78{,}54\\text{ cm}^2$", { value: 78.54, decimals: 2 }],
    ["12,56 cm persegi", { value: 12.56, decimals: 2 }],
    ["12,56 satuan luas", { value: 12.56, decimals: 2 }],
    ["≈ 12,56 cm", { value: 12.56, decimals: 2 }],
    ["± 44", { value: 44, decimals: 0 }],
    ["$\\approx 44$ cm", { value: 44, decimals: 0 }],
    ["90/7 cm", { value: 90 / 7, decimals: 0 }],
    ["$25\\pi$ cm", undefined],
    ["25π cm", undefined],
    ["tiga belas cm", undefined],
    ["kurang dari 12,56 cm", undefined],
    ["bukan 12,56", undefined],
    ["Luas juring = 78,5 cm^2", { value: 78.5, decimals: 1 }],
    ["$12\\frac{4}{7}$", undefined],
    ["12,56 cm dan 6,28 cm", undefined],
  ])("reads %s", (text, expected) => {
    expect(piContext(mc(text, "1"))?.key).toEqual(expected);
  });

  it("is none without a statement, and reads one in the stimulus", () => {
    const question = mc("12,56", "1", "Hitung.");
    expect(piContext(question)).toBeUndefined();
    expect(piContext(question, "Gunakan π = 22/7.")?.pi).toBe("22/7");
  });
});

describe("what refuses a new question", () => {
  const codes = (question: ReturnType<typeof mc>, stimulusMd?: string) =>
    refusingFindings("multiple_choice", question, { stimulusMd }).map((f) => f.code);

  it("is not a key that only the stated pi sets apart from the machine value", () => {
    expect(codes(mc("12,56", "12.566370614359172"))).toEqual([]);
    expect(codes(mc("78,54", "78.5"))).toEqual([]);
    expect(codes(mc("12,56", "12.566370614359172", "Hitung."), "π = 3,14")).toEqual([]);
  });

  it("is still any other mismatch, and every mismatch where no value is stated", () => {
    expect(codes(mc("12,56", "99"))).toEqual(["key_not_final_answer"]);
    expect(codes(mc("12,56", "12.566370614359172", "Hitung."))).toEqual([
      "key_not_final_answer",
    ]);
  });
});
