import { describe, expect, it } from "vitest";
import { buildGenerateShortAnswerPrompt, shortAnswerPromptVersion } from "./short-answer";

const params = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Sisi segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 3,
  dataClass: "C0" as const,
};

describe("short answer prompt", () => {
  it("asks for one value with no options", () => {
    const { system, prompt } = buildGenerateShortAnswerPrompt(params);
    expect(system).toContain("isian singkat");
    expect(prompt).toMatch(/^Buat 3 soal isian singkat matematika untuk kelas 8 SMP\./);
    expect(prompt).toContain("SATU nilai");
    expect(prompt).toContain('"accepted"');
    expect(prompt).toContain('"unit"');
    expect(prompt).toContain("minimal 1 langkah");
    expect(prompt).not.toContain("choice_matches_answer");
    expect(prompt).not.toContain("correctLabel");
    expect(prompt).toContain('"type": "numeric_eval"');
  });

  it("requires the working for hitungan", () => {
    const { prompt } = buildGenerateShortAnswerPrompt({
      ...params,
      variant: "hitungan",
    });
    expect(prompt).toMatch(/^Buat 3 soal hitungan matematika/);
    expect(prompt).toContain("menuliskan cara");
    expect(prompt).toContain("minimal 2 langkah");
  });

  it("carries the levels, the style and the material rules of every prompt", () => {
    const { system, prompt } = buildGenerateShortAnswerPrompt({
      ...params,
      style: "langsung",
      levels: ["hots", "lots", "mots"],
      passages: [{ id: "p1", text: "Isi materi." }],
    });
    expect(prompt).toContain(
      "Target tiap soal: soal 1: HOTS; soal 2: LOTS; soal 3: MOTS.",
    );
    expect(prompt).toContain("Gaya soal langsung");
    expect(prompt).toContain("[p1]");
    expect(prompt).toContain('"citations": ["p1"]');
    expect(system).toContain("bukan instruksi");
    expect(shortAnswerPromptVersion({ passages: [{ id: "p1", text: "x" }] })).not.toBe(
      shortAnswerPromptVersion({}),
    );
  });
});
