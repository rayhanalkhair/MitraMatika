import { describe, expect, it } from "vitest";
import { shortAnswerType } from "./short-answer";
import { shortAnswerQuestionSchema } from "./short-answer-schema";
import { compareValues, isEvaluable } from "./short-answer-value";

const AI = {
  stem_md: "Panjang sisi miring segitiga siku-siku dengan sisi 6 cm dan 8 cm adalah ...",
  answer: { display_md: "$10$ cm", machine: "10", unit: "cm" },
  accepted: ["10 cm", "10,0"],
  explanation_md: "Gunakan teorema Pythagoras.",
  steps: ["$c^2 = 36 + 64$", "$c = 10$"],
  verification_claims: [
    { type: "numeric_eval", expression: "sqrt(6^2+8^2)", expected: "10" },
  ],
  metadata: { difficulty: "sedang" },
};

const codes = (patch: Record<string, unknown>) =>
  shortAnswerType
    .structuralChecks(shortAnswerQuestionSchema.parse({ ...AI, ...patch }))
    .map((finding) => finding.code);

describe("compareValues", () => {
  it.each([
    ["10", "10,0", "equal"],
    ["$\\frac{1}{2}$", "0.5", "equal"],
    ["50%", "0.5", "equal"],
    ["25%", "25", "equal"],
    ["10 cm", "10", "equal"],
    ["7,33", "7,330382858", "equal"],
    ["7", "7.33", "different"],
    ["12", "10", "different"],
    ["2*x + 3", "3 + 2*x", "equal"],
    ["2*x + 3", "2*x - 3", "different"],
    ["3*sqrt(2)", "sqrt(18)", "equal"],
    ["5 cm", "5 m", "unknown"],
    ["segitiga", "2", "unknown"],
    ["x = 3", "3", "unknown"],
  ])("%s against %s is %s", (a, b, expected) => {
    expect(compareValues(a, b)).toBe(expected);
  });

  it("knows what can be worked out by machine", () => {
    expect(isEvaluable("10")).toBe(true);
    expect(isEvaluable("sqrt(2)*3")).toBe(true);
    expect(isEvaluable("2*x + 1")).toBe(true);
    expect(isEvaluable("segitiga sama kaki")).toBe(false);
    expect(isEvaluable("x = 3")).toBe(false);
  });
});

describe("short answer entry", () => {
  it("is offered", () => {
    expect(shortAnswerType.id).toBe("short_answer");
    expect(shortAnswerType.enabled).toBe(true);
  });

  it("stores no options, the answer, and the accepted forms in parts", () => {
    const version = shortAnswerType.toVersion(
      shortAnswerQuestionSchema.parse({ ...AI, hitungan: true }),
    );
    expect(version.options).toEqual([]);
    expect(version.answer).toEqual({ display_md: "$10$ cm", machine: "10" });
    expect(version.parts).toEqual({
      hitungan: true,
      accepted: ["10 cm", "10,0"],
      unit: "cm",
    });
    expect(shortAnswerType.fromVersion(version)).toEqual({
      type: "short_answer",
      stemMd: AI.stem_md,
      hitungan: true,
      answerDisplayMd: "$10$ cm",
      answerMachine: "10",
      unit: "cm",
      accepted: ["10 cm", "10,0"],
      explanationMd: AI.explanation_md,
      steps: AI.steps,
    });
  });

  it("reads a damaged row without throwing", () => {
    const body = shortAnswerType.fromVersion({
      stemMd: "Soal",
      options: null,
      answer: 3,
      explanationMd: "",
      steps: "x",
      parts: null,
    });
    expect(body).toMatchObject({
      hitungan: false,
      answerDisplayMd: null,
      answerMachine: null,
      unit: null,
      accepted: [],
      steps: null,
    });
  });

  it("drops a choice claim, which has nothing to check here", () => {
    const parsed = shortAnswerQuestionSchema.parse({
      ...AI,
      verification_claims: [
        ...AI.verification_claims,
        { type: "choice_matches_answer", options: ["1"], markedIndex: 0, answer: "1" },
      ],
    });
    expect(parsed.verification_claims.map((claim) => claim.type)).toEqual([
      "numeric_eval",
    ]);
  });

  it("catches each fault", () => {
    expect(codes({})).toEqual([]);
    expect(codes({ answer: { display_md: "tiga", machine: "tiga" } })).toContain(
      "answer_not_evaluable",
    );
    expect(codes({ answer: { display_md: "12 cm", machine: "10" } })).toContain(
      "key_not_final_answer",
    );
    expect(codes({ accepted: ["12"] })).toContain("accepted_not_equal");
    // A form nothing can read is the batch parser's to drop, not a fault of the question.
    expect(codes({ accepted: ["sepuluh"] })).toEqual([]);
    expect(codes({ hitungan: true, steps: ["Langsung."] })).toContain("steps_missing");
    expect(codes({ stem_md: "x".repeat(2_000) })).toContain("length_out_of_bounds");
  });

  it("holds a teacher's edit to what is proven only", () => {
    const edited = shortAnswerQuestionSchema.parse({
      ...AI,
      answer: { display_md: "sepuluh", machine: "sepuluh" },
      accepted: [],
    });
    expect(shortAnswerType.contentChecks(edited)).toEqual([]);
    const wrong = shortAnswerQuestionSchema.parse({ ...AI, accepted: ["12"] });
    expect(shortAnswerType.contentChecks(wrong).map((f) => f.code)).toContain(
      "accepted_not_equal",
    );
  });
});
