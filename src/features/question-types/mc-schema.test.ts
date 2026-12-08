import { describe, expect, it } from "vitest";
import { multipleChoiceBatchSchema, multipleChoiceQuestionSchema } from "./mc-schema";

function validQuestion() {
  return {
    stem_md: "Berapakah hasil dari $3^2 + 4^2$?",
    options: [
      { label: "A", text_md: "24" },
      { label: "B", text_md: "25" },
      { label: "C", text_md: "26" },
      { label: "D", text_md: "27" },
    ],
    correctLabel: "B",
    answer: { display_md: "25", machine: "25" },
    explanation_md: "Gunakan teorema Pythagoras.",
    steps: ["Hitung $3^2 = 9$.", "Hitung $4^2 = 16$.", "Jumlahkan: $9 + 16 = 25$."],
    verification_claims: [
      { type: "numeric_eval", expression: "3^2 + 4^2", expected: "25" },
      {
        type: "choice_matches_answer",
        options: ["24", "25", "26", "27"],
        markedIndex: 1,
        answer: "25",
      },
    ],
    metadata: { difficulty: "sedang", estimatedMinutes: 3, tags: ["pythagoras"] },
  };
}

describe("multipleChoiceQuestionSchema", () => {
  it("accepts a valid question", () => {
    expect(multipleChoiceQuestionSchema.safeParse(validQuestion()).success).toBe(true);
  });

  it("rejects fewer than 4 options", () => {
    const q = validQuestion();
    q.options = q.options.slice(0, 3);
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("rejects duplicate option labels", () => {
    const q = validQuestion();
    q.options[1].label = "A";
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("rejects fewer than 2 steps", () => {
    const q = validQuestion();
    q.steps = ["Satu langkah saja."];
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("rejects an empty verification_claims array", () => {
    const q = validQuestion();
    q.verification_claims = [];
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("rejects an invalid difficulty", () => {
    const q = validQuestion();
    q.metadata.difficulty = "gampang";
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("accepts each of the four claim types", () => {
    const claims = [
      { type: "numeric_eval", expression: "2+2", expected: "4" },
      { type: "expression_equivalent", a: "x+1", b: "1+x", variables: ["x"] },
      { type: "equation_solution", equation: "x-1=0", variable: "x", solutions: ["1"] },
      {
        type: "choice_matches_answer",
        options: ["1", "2"],
        markedIndex: 0,
        answer: "1",
      },
    ];
    for (const claim of claims) {
      const q = validQuestion();
      q.verification_claims = [claim as never];
      expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(true);
    }
  });

  it("rejects an unknown claim type", () => {
    const q = validQuestion();
    q.verification_claims = [{ type: "unit_conversion" } as never];
    expect(multipleChoiceQuestionSchema.safeParse(q).success).toBe(false);
  });

  it("reads the thinking level in any case and drops an unknown one", () => {
    const level = (value: unknown) =>
      multipleChoiceQuestionSchema.parse({
        ...validQuestion(),
        metadata: { difficulty: "sedang", level: value },
      }).metadata.level;
    expect(level("HOTS ")).toBe("hots");
    expect(level("lots")).toBe("lots");
    expect(level("C4")).toBeUndefined();
    expect(level(undefined)).toBeUndefined();
  });

  // One missing or empty note must not fail the whole batch: the structural checks judge it.
  it("keeps a wrong option's mistake note and drops an empty or non-text one", () => {
    const q = validQuestion();
    const notes = [String.raw`Menjumlah:\n$$3 + 4$$`, undefined, "   ", null];
    const parsed = multipleChoiceQuestionSchema.parse({
      ...q,
      options: q.options.map((option, i) => ({ ...option, mistake_md: notes[i] })),
    });
    expect(parsed.options.map((option) => option.mistake_md)).toEqual([
      "Menjumlah:\n$$3 + 4$$",
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe("multipleChoiceBatchSchema", () => {
  it("accepts a batch of valid questions", () => {
    const batch = { questions: [validQuestion(), validQuestion()] };
    expect(multipleChoiceBatchSchema.safeParse(batch).success).toBe(true);
  });

  it("rejects an empty batch", () => {
    expect(multipleChoiceBatchSchema.safeParse({ questions: [] }).success).toBe(false);
  });

  it("rejects a batch larger than 10", () => {
    const batch = { questions: Array.from({ length: 11 }, validQuestion) };
    expect(multipleChoiceBatchSchema.safeParse(batch).success).toBe(false);
  });
});

describe("literal backslash-n from the model (S-10)", () => {
  const step = String.raw`Kurangkan 3:\n$$2x = 11 - 3$$\n$$2x = 8$$`;
  const real = "Kurangkan 3:\n$$2x = 11 - 3$$\n$$2x = 8$$";

  it("becomes a real line break in every displayed field, outside maths only", () => {
    const q = validQuestion();
    q.stem_md = String.raw`Jika $a \neq b$:\n$$2x + 3 = 11$$`;
    q.options[0].text_md = String.raw`$x \neq 1$\n$\nu$`;
    q.explanation_md = step;
    q.steps = [step, String.raw`Jadi $\nabla$ ok\n$$x = 4$$`];
    q.answer.display_md = String.raw`$x = 4$\n$$y$$`;
    const parsed = multipleChoiceQuestionSchema.parse(q);
    expect(parsed.stem_md).toBe(String.raw`Jika $a \neq b$:` + "\n$$2x + 3 = 11$$");
    expect(parsed.options[0].text_md).toBe(
      String.raw`$x \neq 1$` + "\n" + String.raw`$\nu$`,
    );
    expect(parsed.explanation_md).toBe(real);
    expect(parsed.steps[0]).toBe(real);
    expect(parsed.steps[1]).toBe(String.raw`Jadi $\nabla$ ok` + "\n$$x = 4$$");
    expect(parsed.answer.display_md).toBe("$x = 4$\n$$y$$");
    expect(parsed.answer.machine).toBe("25");
  });
});
