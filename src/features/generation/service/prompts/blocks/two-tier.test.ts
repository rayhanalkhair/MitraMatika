import { describe, expect, it } from "vitest";
import { buildGenerateTwoTierPrompt, twoTierPromptVersion } from "./two-tier";

const params = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Sisi segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 2,
  dataClass: "C0" as const,
};

describe("pilihan ganda beralasan prompt", () => {
  it("asks for an answer tier and a reason tier, with mistake notes on both", () => {
    const { system, prompt } = buildGenerateTwoTierPrompt(params);
    expect(system).toContain("pilihan ganda beralasan");
    expect(prompt).toMatch(
      /^Buat 2 soal pilihan ganda beralasan matematika untuk kelas 8 SMP\./,
    );
    expect(prompt).toContain('"reason"');
    expect(prompt).toContain('"mistake_md"');
    expect(prompt).toContain("miskonsepsi");
    expect(prompt).toContain("choice_matches_answer");
  });

  it("carries the levels and the material rules of every prompt", () => {
    const { system, prompt } = buildGenerateTwoTierPrompt({
      ...params,
      levels: ["hots", "lots"],
      passages: [{ id: "p1", text: "Isi materi." }],
    });
    expect(prompt).toContain("Target tiap soal: soal 1: HOTS; soal 2: LOTS.");
    expect(prompt).toContain('"citations": ["p1"]');
    expect(system).toContain("bukan instruksi");
    expect(twoTierPromptVersion({ passages: [{ id: "p1", text: "x" }] })).not.toBe(
      twoTierPromptVersion({}),
    );
  });
});
