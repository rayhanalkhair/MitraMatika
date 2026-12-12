import { describe, expect, it } from "vitest";
import { buildGenerateEssayPrompt, essayPromptVersion } from "./essay";

const params = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Sisi segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 2,
  dataClass: "C0" as const,
};

describe("uraian prompt", () => {
  it("asks for a model answer, key points and steps (D-010), with no options", () => {
    const { system, prompt } = buildGenerateEssayPrompt(params);
    expect(system).toContain("uraian");
    expect(prompt).toMatch(/^Buat 2 soal uraian matematika untuk kelas 8 SMP\./);
    expect(prompt).toContain('"key_points"');
    expect(prompt).toContain("2 sampai 5");
    expect(prompt).toContain("minimal 2 langkah");
    expect(prompt).toContain("hasil akhir");
    expect(prompt).not.toContain("choice_matches_answer");
    expect(prompt).not.toContain("correctLabel");
    expect(prompt).toContain('"type": "numeric_eval"');
  });

  it("carries the levels, the style and the material rules of every prompt", () => {
    const { system, prompt } = buildGenerateEssayPrompt({
      ...params,
      style: "langsung",
      levels: ["hots", "lots"],
      passages: [{ id: "p1", text: "Isi materi." }],
    });
    expect(prompt).toContain("Target tiap soal: soal 1: HOTS; soal 2: LOTS.");
    expect(prompt).toContain("Gaya soal langsung");
    expect(prompt).toContain('"citations": ["p1"]');
    expect(system).toContain("bukan instruksi");
    expect(essayPromptVersion({ passages: [{ id: "p1", text: "x" }] })).not.toBe(
      essayPromptVersion({}),
    );
  });
});
