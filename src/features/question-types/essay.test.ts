import { describe, expect, it } from "vitest";
import { essayQuestionSchema } from "./essay-schema";
import { essayType } from "./essay";

const AI = {
  stem_md: "Sebuah persegi panjang berukuran 8 cm dan 6 cm. Hitung panjang diagonalnya.",
  answer: {
    display_md: "Dengan Pythagoras, $d = \\sqrt{8^2 + 6^2} = 10$ cm.",
    machine: "10",
    unit: "cm",
  },
  key_points: ["Menulis rumus Pythagoras.", "Menghitung akar dari 100."],
  explanation_md: "Diagonal adalah sisi miring.",
  steps: ["Tulis rumus.", "Hitung."],
  verification_claims: [
    { type: "numeric_eval", expression: "sqrt(8^2+6^2)", expected: "10" },
  ],
  metadata: { difficulty: "sedang" },
};

const check = (patch: Record<string, unknown>) =>
  essayType
    .structuralChecks(essayQuestionSchema.parse({ ...AI, ...patch }))
    .map((finding) => finding.code);

describe("uraian", () => {
  it("keeps the model answer, the key points and one score (D-010)", () => {
    const version = essayType.toVersion(essayQuestionSchema.parse(AI));
    expect(version.options).toEqual([]);
    expect(version.answer).toEqual({ display_md: AI.answer.display_md, machine: "10" });
    expect(version.parts).toEqual({ key_points: AI.key_points, unit: "cm" });
    const body = essayType.fromVersion(version);
    expect(body).toMatchObject({
      keyPoints: AI.key_points,
      unit: "cm",
      answerMachine: "10",
    });
    expect(essayType.keyParts(body, 5)).toEqual([
      { answerMd: AI.answer.display_md, points: 5 },
    ]);
  });

  it("asks for 2 to 5 key points, each within the limit", () => {
    expect(check({ key_points: ["Satu."] })).toContain("key_point_count");
    expect(
      check({ key_points: Array.from({ length: 6 }, (_, i) => `P${String(i)}`) }),
    ).toContain("key_point_count");
    expect(check({ key_points: ["x".repeat(301), "Dua."] })).toContain(
      "length_out_of_bounds",
    );
  });

  it("asks a generated question for a computable final result and two steps", () => {
    expect(check({ answer: { display_md: "Jelaskan.", machine: "sepuluh" } })).toContain(
      "answer_not_evaluable",
    );
    expect(check({ steps: ["Hitung."] })).toContain("steps_missing");
    // A teacher's edit is held to what is proven wrong only.
    expect(
      essayType.contentChecks(essayQuestionSchema.parse({ ...AI, steps: ["Hitung."] })),
    ).toEqual([]);
  });

  it("bounds the model answer", () => {
    expect(check({ answer: { display_md: "x".repeat(2_001), machine: "10" } })).toContain(
      "length_out_of_bounds",
    );
  });

  it("drops the claims that cannot belong to it", () => {
    const parsed = essayQuestionSchema.parse({
      ...AI,
      verification_claims: [
        ...AI.verification_claims,
        { type: "statement_truth", index: 0, truth: true },
      ],
    });
    expect(parsed.verification_claims).toHaveLength(1);
  });

  it("reads a stored row that holds no parts as not reviewable", () => {
    const body = essayType.fromVersion({
      stemMd: "Soal",
      options: [],
      answer: {},
      explanationMd: "",
      steps: [],
    });
    expect(body).toMatchObject({ keyPoints: null, answerDisplayMd: null });
  });

  it("searches the stem, the model answer, the key points and the explanation", () => {
    const version = essayType.toVersion(essayQuestionSchema.parse(AI));
    expect(essayType.searchText(version)).toEqual([
      AI.stem_md,
      AI.answer.display_md,
      ...AI.key_points,
      AI.explanation_md,
    ]);
  });
});
