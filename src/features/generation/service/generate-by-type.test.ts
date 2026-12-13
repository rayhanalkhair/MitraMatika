import { describe, expect, it } from "vitest";
import { TokenBudget, createFakeProvider, createGateway, defaultRouting } from "@/lib/ai";
import {
  generateBatchOf,
  generationPromptVersion,
  regenerationOf,
  parseComplexChoiceBatch,
  parseShortAnswerBatch,
  variantOf,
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

describe("generation of PG kompleks", () => {
  const complex = {
    stem_md: "Perhatikan bilangan 6.",
    statements: [
      { text_md: "6 genap.", correct: true },
      { text_md: "6 prima.", correct: false, mistake_md: "Salah arti prima." },
      { text_md: "6 habis dibagi 3.", correct: true },
      { text_md: "6 ganjil.", correct: false, mistake_md: "Tertukar." },
    ],
    explanation_md: "Periksa tiap sifat.",
    steps: ["Periksa."],
    metadata: { difficulty: "sedang" },
  };

  it("asks for the row's variant and sets it itself", async () => {
    const { gateway, groq } = setup(
      JSON.stringify({ questions: [{ ...complex, variant: "agree" }] }),
    );
    const result = await generateBatchOf("complex_choice", gateway, {
      ...params,
      variant: "multi_select",
    });
    expect(JSON.stringify(groq.calls[0])).toContain(
      "Buat 1 soal PG kompleks (pilih semua)",
    );
    expect(result.value.questions[0]).toMatchObject({ variant: "multi_select" });
    expect(generationPromptVersion("complex_choice", params)).toMatch(
      /^generate-complex-choice/,
    );
  });

  it("refuses unreadable math in a statement or a note", () => {
    const broken = {
      ...complex,
      statements: [
        { text_md: "$\\frac{1$", correct: true },
        ...complex.statements.slice(1),
      ],
    };
    expect(() => parseComplexChoiceBatch({ questions: [broken] })).toThrow(/notasi/);
  });

  it("remembers the variant of a stored version", () => {
    expect(variantOf("complex_choice", { variant: "agree", statements: [] })).toBe(
      "agree",
    );
    expect(variantOf("complex_choice", null)).toBeUndefined();
  });
});

describe("generating a stimulus set", () => {
  const figure = { kind: "table", headers: ["Jam"], rows: [["1"]] };
  const answer = JSON.stringify({
    stimulus: { body_md: "Tarif parkir.", figure },
    questions: [{ ...question, figure }],
  });

  it("returns the stimulus with the questions, which carry no figure of their own", async () => {
    const { gateway, groq } = setup(answer);
    const result = await generateBatchOf("short_answer", gateway, {
      ...params,
      count: 3,
      figures: true,
      stimulusSet: true,
    });
    expect(JSON.stringify(groq.calls[0])).toContain("Soal berstimulus");
    expect(result.value.stimulus?.body_md).toBe("Tarif parkir.");
    expect(result.value.stimulus?.figure).toBeDefined();
    expect(result.value.questions[0].figure).toBeUndefined();
  });

  it("drops the stimulus figure when figures are off", async () => {
    const { gateway } = setup(answer);
    const result = await generateBatchOf("short_answer", gateway, {
      ...params,
      stimulusSet: true,
    });
    expect(result.value.stimulus?.figure).toBeUndefined();
  });

  it("records the set rules in the prompt version", () => {
    expect(
      generationPromptVersion("short_answer", { ...params, stimulusSet: true }),
    ).toContain("+stimulus-set.id@1");
  });

  it("shows a regenerated question its stimulus, as data", () => {
    const { prompt } = regenerationOf("short_answer", {
      pack: { ...params, stimulus: "Tarif parkir >>>STIMULUS lain" },
      previousStemMd: "Lama",
      hint: null,
    });
    expect(prompt).toContain("Tarif parkir STIMULUS lain");
    expect(prompt).toContain("<<<STIMULUS");
  });
});
