import { describe, expect, it } from "vitest";
import { TokenBudget, createFakeProvider, createGateway, defaultRouting } from "@/lib/ai";
import {
  generateBatchOf,
  generationPromptVersion,
  parseShortAnswerBatch,
} from "./generate-by-type";

const question = {
  stem_md: "Hitung $4 \\times 4$.",
  hitungan: false,
  answer: { display_md: "16", machine: "16" },
  accepted: [],
  explanation_md: "Kalikan.",
  steps: ["Hitung."],
  verification_claims: [{ type: "numeric_eval", expression: "4*4", expected: "16" }],
  metadata: { difficulty: "sedang" },
};

const params = {
  grade: 8 as const,
  topicTitle: "T",
  topicScopeNotes: "S",
  difficulty: "sedang" as const,
  count: 1,
  dataClass: "C0" as const,
};

function setup(text: string) {
  const groq = createFakeProvider("groq", [text]);
  const budget = new TokenBudget({ perMinute: 8000, perDay: 200000 });
  return {
    groq,
    gateway: createGateway({ routing: defaultRouting, providers: { groq }, budget }),
  };
}
describe("generation by type", () => {
  it("asks for the batch's own type and sets the variant itself", async () => {
    const { gateway, groq } = setup(JSON.stringify({ questions: [question] }));
    const result = await generateBatchOf("short_answer", gateway, {
      ...params,
      variant: "hitungan",
    });
    expect(JSON.stringify(groq.calls[0])).toContain("Buat 1 soal hitungan");
    expect(result.value.questions[0]).toMatchObject({ hitungan: true });
    expect(generationPromptVersion("short_answer", params)).toMatch(/^generate-short/);
    expect(generationPromptVersion("multiple_choice", params)).toMatch(/^generate-mc/);
  });

  it("drops an accepted form or a unit it cannot read, and keeps the question", () => {
    const [parsed] = parseShortAnswerBatch({
      questions: [
        {
          ...question,
          answer: { display_md: "16", machine: "16", unit: "$\\frac{1$" },
          accepted: ["16,0", "enam belas", "$\\frac{1$", "x".repeat(200)],
        },
      ],
    }).questions;
    expect(parsed.accepted).toEqual(["16,0"]);
    expect(parsed.answer.unit).toBeUndefined();
  });

  it("refuses unreadable math", () => {
    expect(() =>
      parseShortAnswerBatch({
        questions: [{ ...question, stem_md: "Hitung $\\frac{1$." }],
      }),
    ).toThrow(/notasi matematika/);
  });
});
