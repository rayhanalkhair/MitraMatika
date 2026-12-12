import { describe, expect, it } from "vitest";
import { QUESTION_TYPES } from "@/lib/question-types";
import {
  builtQuestionType,
  ENABLED_QUESTION_TYPES,
  questionTypes,
  type BuiltQuestionType,
  typeDef,
  versionSearchTexts,
} from "./index";

// One table row per built type: an AI answer that parses, and one planted fault per check code.
const SAMPLES = {
  multiple_choice: {
    ai: {
      stem_md: "Hitung $3 + 3$.",
      options: [
        { label: "A", text_md: "5", mistake_md: "Kurang satu." },
        { label: "B", text_md: "6" },
        { label: "C", text_md: "7", mistake_md: "Lebih satu." },
        { label: "D", text_md: "8", mistake_md: "Lebih dua." },
      ],
      correctLabel: "B",
      answer: { display_md: "6", machine: "6" },
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Tulis soalnya.", "Jumlahkan."],
      verification_claims: [{ type: "numeric_eval", expression: "3+3", expected: "6" }],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      options_not_distinct: {
        options: [
          { label: "A", text_md: "6" },
          { label: "B", text_md: "6" },
          { label: "C", text_md: "7" },
          { label: "D", text_md: "8" },
        ],
      },
      key_not_final_answer: { correctLabel: "A" },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
      mistake_note_missing: {
        options: [
          { label: "A", text_md: "5" },
          { label: "B", text_md: "6" },
          { label: "C", text_md: "7" },
          { label: "D", text_md: "8" },
        ],
      },
    },
  },
  short_answer: {
    ai: {
      stem_md: "Hitung $3 + 3$.",
      answer: { display_md: "6", machine: "6" },
      accepted: ["6,0"],
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Tulis soalnya.", "Jumlahkan."],
      verification_claims: [{ type: "numeric_eval", expression: "3+3", expected: "6" }],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      key_not_final_answer: { answer: { display_md: "7", machine: "6" } },
      accepted_not_equal: { accepted: ["7"] },
      answer_not_evaluable: { answer: { display_md: "enam", machine: "enam" } },
      steps_missing: { hitungan: true, steps: ["Jumlahkan."] },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
    },
  },
  complex_choice: {
    ai: {
      stem_md: "Perhatikan operasi berikut.",
      variant: "true_false",
      statements: [
        {
          text_md: "$3 + 3 = 6$",
          correct: true,
          check: { expression: "3+3", value: "6" },
        },
        { text_md: "$3 + 3 = 7$", correct: false, mistake_md: "Lebih satu." },
        { text_md: "$3 + 3$ genap.", correct: true },
      ],
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Jumlahkan."],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      options_not_distinct: {
        statements: [
          { text_md: "6", correct: true },
          { text_md: "6", correct: true },
          { text_md: "7", correct: true },
        ],
      },
      mistake_note_missing: {
        statements: [
          { text_md: "Satu.", correct: false },
          { text_md: "Dua.", correct: true },
          { text_md: "Tiga.", correct: true },
        ],
      },
      statement_count: { variant: "multi_select" },
      correct_count: {
        variant: "multi_select",
        statements: [
          { text_md: "Satu.", correct: true },
          { text_md: "Dua.", correct: true },
          { text_md: "Tiga.", correct: true },
          { text_md: "Empat.", correct: true },
        ],
      },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
    },
  },
  essay: {
    ai: {
      stem_md: "Hitung $3 + 3$ dan jelaskan caranya.",
      answer: { display_md: "$3 + 3 = 6$", machine: "6" },
      key_points: ["Menulis operasi.", "Menghitung hasil."],
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Tulis soalnya.", "Jumlahkan."],
      verification_claims: [{ type: "numeric_eval", expression: "3+3", expected: "6" }],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      key_point_count: { key_points: ["Satu."] },
      answer_not_evaluable: { answer: { display_md: "enam", machine: "enam" } },
      steps_missing: { steps: ["Jumlahkan."] },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
    },
  },
  matching: {
    ai: {
      stem_md: "Jodohkan setiap operasi dengan hasilnya.",
      pairs: [
        {
          premise_md: "$3 + 3$",
          response_md: "6",
          check: { expression: "3+3", value: "6" },
        },
        { premise_md: "$4 + 4$", response_md: "8" },
        { premise_md: "$5 + 5$", response_md: "10" },
      ],
      extras: ["12"],
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Jumlahkan."],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      statement_count: {
        pairs: [
          { premise_md: "$3 + 3$", response_md: "6" },
          { premise_md: "$4 + 4$", response_md: "8" },
        ],
      },
      response_count: { extras: [] },
      options_not_distinct: { extras: ["6"] },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
    },
  },
  two_tier: {
    ai: {
      stem_md: "Hitung $3 + 3$.",
      options: [
        { label: "A", text_md: "5", mistake_md: "Kurang satu." },
        { label: "B", text_md: "6" },
        { label: "C", text_md: "7", mistake_md: "Lebih satu." },
        { label: "D", text_md: "8", mistake_md: "Lebih dua." },
      ],
      correctLabel: "B",
      reason: {
        options: [
          { label: "A", text_md: "Karena dikurangi.", mistake_md: "Salah operasi." },
          { label: "B", text_md: "Karena dijumlahkan." },
          { label: "C", text_md: "Karena dikalikan.", mistake_md: "Salah operasi." },
          { label: "D", text_md: "Karena dibagi.", mistake_md: "Salah operasi." },
        ],
        correctLabel: "B",
      },
      answer: { display_md: "6", machine: "6" },
      explanation_md: "Jumlahkan kedua bilangan.",
      steps: ["Tulis soalnya.", "Jumlahkan."],
      verification_claims: [{ type: "numeric_eval", expression: "3+3", expected: "6" }],
      metadata: { difficulty: "sedang" },
    },
    faults: {
      key_not_final_answer: { correctLabel: "A" },
      length_out_of_bounds: { stem_md: "x".repeat(2_000) },
    },
  },
} satisfies Record<
  BuiltQuestionType,
  { ai: unknown; faults: Record<string, Record<string, unknown>> }
>;

const built = Object.keys(questionTypes) as BuiltQuestionType[];

describe.each(built)("question type %s", (type) => {
  const def = typeDef(type);
  const sample = SAMPLES[type];

  it("is registered under one of the stored ids", () => {
    expect(def.id).toBe(type);
    expect(QUESTION_TYPES).toContain(type);
  });

  it("parses its AI sample", () => {
    expect(def.aiSchema.safeParse(sample.ai).success).toBe(true);
  });

  it("round-trips through the stored version columns", () => {
    const ai = def.aiSchema.parse(sample.ai);
    const body = def.fromVersion(def.toVersion(ai));
    expect(body.type).toBe(type);
    expect(body.stemMd).toBe(ai.stem_md);
    expect(body.explanationMd).toBe(ai.explanation_md);
    expect(body.steps).toEqual(ai.steps);
  });

  it("passes the checks on the sample and catches each planted fault", () => {
    expect(def.structuralChecks(def.aiSchema.parse(sample.ai))).toEqual([]);
    for (const [code, patch] of Object.entries(sample.faults)) {
      const faulty = def.aiSchema.parse({ ...sample.ai, ...patch });
      expect(def.structuralChecks(faulty).map((finding) => finding.code)).toContain(code);
    }
  });

  it("splits the item points over its key parts", () => {
    const body = def.fromVersion(def.toVersion(def.aiSchema.parse(sample.ai)));
    const parts = def.keyParts(body, 5);
    expect(parts.reduce((sum, part) => sum + part.points, 0)).toBe(5);
  });

  it("gives search text and a token estimate", () => {
    const version = def.toVersion(def.aiSchema.parse(sample.ai));
    expect(def.searchText(version).join(" ").trim()).not.toBe("");
    expect(def.tokensPerQuestion).toBeGreaterThan(0);
    expect(def.claimKinds.length).toBeGreaterThan(0);
  });
});

describe("registry", () => {
  it("enables the built types, and every enabled type is built", () => {
    expect(ENABLED_QUESTION_TYPES).toEqual([
      "multiple_choice",
      "short_answer",
      "complex_choice",
      "essay",
      "two_tier",
    ]);
    expect(built.filter((type) => questionTypes[type].enabled)).toEqual(
      ENABLED_QUESTION_TYPES,
    );
    expect(questionTypes.matching.enabled).toBe(false);
  });

  it("gives search texts for any stored type, built or not", () => {
    const version = {
      stemMd: "Soal",
      options: [{ label: "A", text_md: "Lima" }],
      answer: {},
      explanationMd: "Penjelasan",
      steps: [],
    };
    expect(versionSearchTexts("multiple_choice", version)).toEqual([
      "Soal",
      "Lima",
      "Penjelasan",
    ]);
    expect(versionSearchTexts("unbuilt", version)).toEqual(["Soal", "Penjelasan"]);
    expect(versionSearchTexts("multiple_choice", { ...version, options: null })).toEqual([
      "Soal",
      "Penjelasan",
    ]);
  });

  it("knows which stored types are built", () => {
    expect(builtQuestionType("multiple_choice")).toBe("multiple_choice");
    expect(builtQuestionType("unbuilt")).toBeNull();
    expect(builtQuestionType("toString")).toBeNull();
  });
});
