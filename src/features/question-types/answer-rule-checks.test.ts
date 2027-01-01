// The checks of a new question judged by its answer rule.
import { describe, expect, it } from "vitest";
import { DEFAULT_ANSWER_RULES, type AnswerRules } from "@/lib/answer-rules";
import { essayQuestionSchema } from "./essay-schema";
import { fitNewQuestion, fitQuestionRules } from "./fit-question-rules";
import { refusingFindings } from "./pi-context";
import { typeDef } from "./registry";
import { shortAnswerQuestionSchema } from "./short-answer-schema";
import { machineValueOf } from "./short-answer-value";

const question = (
  key: string,
  machine = "22/3",
  { stem = "Berapa hasil 22 : 3?", accepted = [] as string[] } = {},
) =>
  shortAnswerQuestionSchema.parse({
    stem_md: stem,
    answer: { display_md: key, machine },
    accepted,
    explanation_md: "Hitung.",
    steps: ["Satu.", "Dua."],
    verification_claims: [{ type: "numeric_eval", expression: "22/3", expected: "22/3" }],
    metadata: { difficulty: "sedang" },
  });

const essay = (machine: string) =>
  essayQuestionSchema.parse({
    stem_md: "Jelaskan cara menghitung 22 : 3.",
    answer: { display_md: "Bagi 22 dengan 3, hasilnya sekitar 7.", machine },
    key_points: ["Membagi.", "Menulis hasil."],
    explanation_md: "Hitung.",
    steps: ["Satu.", "Dua."],
    verification_claims: [{ type: "numeric_eval", expression: "22/3", expected: "22/3" }],
    metadata: { difficulty: "sedang" },
  });

const round = (places: 0 | 1 | 2 | 3): AnswerRules => ({
  exactness: { kind: "round", places },
  unit: "required",
});

const refused = (q: ReturnType<typeof question>, rules?: AnswerRules | null) =>
  refusingFindings("short_answer", q, { rules });

const fit = (
  q: ReturnType<typeof question>,
  defaults = DEFAULT_ANSWER_RULES,
  stimulusMd?: string,
) => fitQuestionRules("short_answer", q, defaults, { stimulusMd });

describe("a generated answer written rounded", () => {
  it.each<[string, 0 | 1]>([
    ["7", 0],
    ["7,3", 1],
  ])("passes %s for 22/3 under its fitted rule only", (key, places) => {
    const q = question(key);
    expect(refused(q).map((f) => f.code)).toEqual(["key_not_final_answer"]);
    const rules = fit(q);
    expect(rules).toEqual(round(places));
    expect(refused(q, rules)).toEqual([]);
  });

  it("still refuses a wrong key under its fitted rule", () => {
    const q = question("8");
    for (const defaults of [DEFAULT_ANSWER_RULES, round(1)]) {
      expect(refused(q, fit(q, defaults)).map((f) => f.code)).toEqual([
        "key_not_final_answer",
      ]);
    }
  });

  it("keeps the mismatch that only the stated pi explains", () => {
    const q = question("12,56", "12.566370614359172", {
      stem: "Keliling lingkaran berjari-jari 2 cm adalah ... (gunakan π ≈ 3,14)",
    });
    expect(refused(q, fit(q))).toEqual([]);
    expect(refused(q, round(2))).toEqual([]);
  });

  it("follows a rounding stated in the stimulus of the set", () => {
    const stimulusMd = "Bulatkan setiap jawaban sampai satu desimal.";
    const q = question("7,3");
    const rules = fit(q, DEFAULT_ANSWER_RULES, stimulusMd);
    expect(rules).toEqual(round(1));
    expect(refusingFindings("short_answer", q, { stimulusMd, rules })).toEqual([]);
  });
});

describe("the message of a key that breaks its rule", () => {
  const messages = (q: ReturnType<typeof question>, rules: AnswerRules) =>
    typeDef("short_answer")
      .contentChecks(q, { rules })
      .map((f) => [f.code, f.message]);

  it("says that only the rounding is wrong", () => {
    expect(messages(question("7,33", "22/3", { accepted: ["7,333"] }), round(1))).toEqual(
      [
        [
          "key_not_final_answer",
          "Kunci jawaban tidak dibulatkan sesuai aturan jawaban (sampai 1 desimal).",
        ],
        ["accepted_not_equal", "Bentuk jawaban lain tidak sesuai aturan jawaban: 7,333."],
      ],
    );
    expect(messages(question("7,33"), round(0))).toEqual([
      [
        "key_not_final_answer",
        "Kunci jawaban tidak dibulatkan sesuai aturan jawaban (ke satuan terdekat).",
      ],
    ]);
  });

  it("says the value is wrong when it is, apart from the rounded forms", () => {
    expect(
      messages(question("9,5", "22/3", { accepted: ["9", "7,333"] }), round(1)),
    ).toEqual([
      [
        "key_not_final_answer",
        "Jawaban yang ditampilkan tidak sama dengan jawaban akhir.",
      ],
      ["accepted_not_equal", "Bentuk jawaban lain tidak sama nilainya: 9."],
      ["accepted_not_equal", "Bentuk jawaban lain tidak sesuai aturan jawaban: 7,333."],
    ]);
  });
});

describe("the rule fitted to a question", () => {
  it("is fitted to the value of an uraian, not to its worked answer", () => {
    const fitted = (machine: string) =>
      fitQuestionRules("essay", essay(machine), round(2), {});
    expect(fitted("22/3")).toEqual(round(2));
    expect(fitted("7.5")).toEqual(DEFAULT_ANSWER_RULES);
  });

  it("reads a typed uraian's answer only when it is a plain value", () => {
    const typed = (display: string, defaults: AnswerRules) => {
      const q = essay(machineValueOf(display));
      q.answer.display_md = display;
      return fitQuestionRules("essay", q, defaults, { typed: true });
    };
    const near: AnswerRules = {
      exactness: { kind: "tolerance", amount: "0.5" },
      unit: "required",
    };
    expect(typed("7,33 cm", round(2))).toEqual(round(2));
    expect(typed("7,3 cm", round(2))).toEqual(DEFAULT_ANSWER_RULES);
    const worked = "Bagi 22 dengan 3, jadi hasilnya 7,33 cm.";
    expect(typed(worked, near)).toEqual(near);
    expect(typed(worked, round(2))).toEqual(DEFAULT_ANSWER_RULES);
  });

  it("is none for the other types", () => {
    for (const type of [
      "multiple_choice",
      "two_tier",
      "complex_choice",
      "matching",
    ] as const) {
      expect(fitQuestionRules(type, question("7"), round(1), {})).toBeNull();
    }
  });
});

describe("a question fresh from the AI", () => {
  const prepare = (q: ReturnType<typeof question>, defaults = DEFAULT_ANSWER_RULES) =>
    fitNewQuestion("short_answer", q, defaults);

  it("loses the accepted forms that are right but not rounded as ruled", () => {
    const q = question("7,33", "22/3", { accepted: ["7,333", "22/3", "7,33"] });
    const fresh = prepare(q);
    expect(fresh.rules).toEqual(round(2));
    expect(fresh.question).toMatchObject({ accepted: ["22/3", "7,33"] });
    expect(q.accepted).toEqual(["7,333", "22/3", "7,33"]);
    expect(refused(fresh.question as typeof q, fresh.rules)).toEqual([]);
  });

  it("keeps a form with a wrong value, so the question is refused", () => {
    const fresh = prepare(question("7,33", "22/3", { accepted: ["8"] }));
    expect(fresh.question).toMatchObject({ accepted: ["8"] });
    expect(
      refused(fresh.question as ReturnType<typeof question>, fresh.rules),
    ).toMatchObject([{ code: "accepted_not_equal" }]);
  });

  it("keeps every form when the rule does not round", () => {
    const q = question("22/3", "22/3", { accepted: ["7,333"] });
    expect(prepare(q).question).toBe(q);
  });
});
