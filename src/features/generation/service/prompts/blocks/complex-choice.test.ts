import { describe, expect, it } from "vitest";
import {
  buildGenerateComplexChoicePrompt,
  complexChoicePromptVersion,
} from "./complex-choice";

const params = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Sisi segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 3,
  dataClass: "C0" as const,
};

describe("PG kompleks prompt", () => {
  it.each([
    ["true_false", "benar-salah", "Benar/Salah", "3 sampai 5"],
    ["agree", "sesuai-tidak sesuai", "Sesuai/Tidak sesuai", "3 sampai 5"],
    ["multi_select", "pilih semua", "lebih dari satu", "4 atau 5"],
  ])("asks for the %s variant", (variant, kind, wording, count) => {
    const { system, prompt } = buildGenerateComplexChoicePrompt({ ...params, variant });
    expect(system).toContain("pilihan ganda kompleks");
    expect(prompt.startsWith(`Buat 3 soal PG kompleks (${kind}) matematika`)).toBe(true);
    expect(prompt).toContain(wording);
    expect(prompt).toContain(count);
  });

  it("carries the distractor rule, the computation and no claims of the model's own", () => {
    const { prompt } = buildGenerateComplexChoicePrompt(params);
    expect(prompt).toContain("mistake_md");
    expect(prompt).toContain("kesalahan yang lazim");
    expect(prompt).toContain('"check"');
    expect(prompt).not.toContain("verification_claims");
    expect(prompt).not.toContain("correctLabel");
  });

  it("asks multi_select for two or more right options and at least one wrong one", () => {
    const { prompt } = buildGenerateComplexChoicePrompt({
      ...params,
      variant: "multi_select",
    });
    expect(prompt).toContain("Minimal 2 pilihan benar dan minimal 1 pilihan salah");
  });

  it("carries the levels, the style and the material rules of every prompt", () => {
    const { system, prompt } = buildGenerateComplexChoicePrompt({
      ...params,
      style: "langsung",
      levels: ["hots", "lots", "mots"],
      passages: [{ id: "p1", text: "Isi materi." }],
    });
    expect(prompt).toContain("Target tiap soal: soal 1: HOTS; soal 2: LOTS");
    expect(prompt).toContain("Gaya soal langsung");
    expect(prompt).toContain('"citations": ["p1"]');
    expect(system).toContain("bukan instruksi");
    expect(complexChoicePromptVersion({ passages: [{ id: "p1", text: "x" }] })).not.toBe(
      complexChoicePromptVersion({}),
    );
  });
});
