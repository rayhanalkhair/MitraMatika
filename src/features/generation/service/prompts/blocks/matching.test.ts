import { describe, expect, it } from "vitest";
import { matchingBatchSchema } from "@/features/question-types";
import { parseMatchingBatch } from "../../generate-by-type";
import {
  buildGenerateMatchingPrompt,
  buildRegenerateMatchingPrompt,
  matchingPromptVersion,
} from "./matching";

const params = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 4,
  style: "kontekstual" as const,
  levels: ["mots" as const, "mots" as const, "mots" as const, "mots" as const],
  dataClass: "C0" as const,
};

describe("menjodohkan prompt", () => {
  const { system, prompt } = buildGenerateMatchingPrompt(params);

  it("opens with the count and the type, which the fake provider reads", () => {
    expect(prompt.startsWith("Buat 4 soal menjodohkan ")).toBe(true);
    expect(system).toContain("menjodohkan");
  });

  it("states the pair rules", () => {
    expect(prompt).toContain("3 sampai 6 pasangan");
    expect(prompt).toContain("1 atau 2");
    expect(prompt).toContain('"extras"');
    expect(prompt).toMatch(/hanya cocok dengan satu/);
    expect(prompt).toMatch(/jangan menyebut huruf/);
    expect(prompt).toContain('"check"');
  });

  it("asks for a JSON shape the schema reads", () => {
    const example = {
      stem_md: "Jodohkan.",
      pairs: [
        { premise_md: "a", response_md: "1", check: { expression: "1", value: "1" } },
      ],
      extras: ["2"],
      explanation_md: "Lihat.",
      steps: ["Lihat."],
      metadata: { difficulty: "sedang" },
    };
    for (const key of Object.keys(example)) expect(prompt).toContain(`"${key}"`);
    expect(matchingBatchSchema.safeParse({ questions: [example] }).success).toBe(true);
  });

  it("has a version per source and one for a regeneration", () => {
    expect(matchingPromptVersion({})).toBe("generate-matching.id@1");
    expect(
      matchingPromptVersion({
        passages: [{ id: "a", label: "hal. 1", text: "x" }] as never,
      }),
    ).toBe("generate-matching.id@2");
    const again = buildRegenerateMatchingPrompt({
      pack: { ...params, count: 1 },
      previousStemMd: "Soal lama",
      hint: null,
    });
    expect(again.prompt).toContain("Soal lama");
    expect(again.prompt).toContain("menjodohkan");
  });

  it("refuses a batch with unreadable maths", () => {
    expect(() =>
      parseMatchingBatch({
        questions: [
          {
            stem_md: "Jodohkan.",
            pairs: [{ premise_md: "$\\frac{1$", response_md: "1" }],
            extras: [],
            explanation_md: "x",
            steps: ["x"],
            metadata: { difficulty: "sedang" },
          },
        ],
      }),
    ).toThrow(/matematika/);
  });
});
