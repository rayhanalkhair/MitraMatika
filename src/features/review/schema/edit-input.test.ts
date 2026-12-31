import { describe, expect, it } from "vitest";
import { LENGTH_LIMITS } from "@/features/generation";
import { COMPLEX_LIMITS } from "@/features/question-types";
import {
  COMPLEX_EDIT_LIMITS,
  EDIT_LIMITS,
  editFormSchema,
  editFormSchemaFor,
  editInputSchema,
  parseEditInput,
  type EditInput,
} from "./edit-input";

const valid: EditInput = {
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "Jumlahkan.",
  steps: ["Tulis soalnya.", "Jumlahkan."],
};

describe("parseEditInput", () => {
  it("accepts a complete edit and trims the text", () => {
    const result = parseEditInput({ ...valid, stemMd: "  Hitung $1 + 1$.  " });
    expect(result).toEqual({ ok: true, value: valid });
  });

  it("drops blank steps", () => {
    const result = parseEditInput({ ...valid, steps: ["Satu.", "  ", "Dua."] });
    expect(result).toMatchObject({ ok: true, value: { steps: ["Satu.", "Dua."] } });
  });

  it("names the field that is empty", () => {
    const result = parseEditInput({
      ...valid,
      stemMd: " ",
      options: valid.options.map((o) => (o.label === "C" ? { ...o, textMd: "" } : o)),
    });
    expect(result).toEqual({ ok: false, fields: ["stemMd", "options.2.textMd"] });
  });

  it("requires four distinct labels and a key among them", () => {
    const dup = parseEditInput({
      ...valid,
      options: valid.options.map((o) => ({ ...o, label: "A" })),
    });
    expect(dup.ok).toBe(false);
    expect(parseEditInput({ ...valid, correctLabel: "E" }).ok).toBe(false);
  });

  it("requires the labels A to D in order", () => {
    const reversed = parseEditInput({ ...valid, options: [...valid.options].reverse() });
    expect(reversed.ok).toBe(false);
  });

  it("caps the number of step lines before blanks are dropped", () => {
    const many = parseEditInput({
      ...valid,
      steps: Array.from({ length: LENGTH_LIMITS.maxSteps * 4 + 1 }, () => ""),
    });
    expect(many.ok).toBe(false);
  });

  it("rejects text over the length limits, at the same limits as the structural check", () => {
    expect(EDIT_LIMITS).toEqual(LENGTH_LIMITS);
    const long = parseEditInput({ ...valid, stemMd: "x".repeat(LENGTH_LIMITS.stem + 1) });
    expect(long).toEqual({ ok: false, fields: ["stemMd"] });
    const steps = parseEditInput({
      ...valid,
      steps: Array.from({ length: LENGTH_LIMITS.maxSteps + 1 }, () => "x"),
    });
    expect(steps.ok).toBe(false);
  });

  it("rejects anything that is not an object", () => {
    expect(parseEditInput(null)).toEqual({ ok: false, fields: [] });
    expect(parseEditInput("x")).toEqual({ ok: false, fields: [] });
  });
});

const form = {
  ...valid,
  steps: [{ textMd: "Tulis soalnya." }, { textMd: "Jumlahkan." }],
};
const formFields = (input: unknown) => {
  const parsed = editFormSchema.safeParse(input);
  return parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")))];
};

describe("editInputSchema", () => {
  it("is the schema behind parseEditInput", () => {
    expect(editInputSchema.safeParse(valid).success).toBe(true);
    expect(editInputSchema.safeParse({ ...valid, stemMd: "" }).success).toBe(false);
  });
});

describe("editFormSchema", () => {
  it("turns the step rows into the steps of an EditInput, trimmed, blanks dropped", () => {
    const result = editFormSchema.safeParse({
      ...form,
      stemMd: "  Hitung $1 + 1$.  ",
      steps: [{ textMd: " Tulis soalnya. " }, { textMd: "  " }, { textMd: "Jumlahkan." }],
    });
    expect(result).toMatchObject({ success: true, data: valid });
  });

  it("accepts no steps", () => {
    expect(editFormSchema.safeParse({ ...form, steps: [] })).toMatchObject({
      success: true,
      data: { steps: [] },
    });
  });

  it("names the invalid fields by the form's own paths", () => {
    expect(
      formFields({
        ...form,
        stemMd: " ",
        options: form.options.map((o) => (o.label === "C" ? { ...o, textMd: "" } : o)),
        steps: [{ textMd: "ok" }, { textMd: "x".repeat(EDIT_LIMITS.step + 1) }],
      }),
    ).toEqual(["stemMd", "options.2.textMd", "steps.1.textMd"]);
  });

  it("refuses more steps than the limit once blanks are dropped, and a flat step list", () => {
    const many = Array.from({ length: EDIT_LIMITS.maxSteps + 1 }, () => ({
      textMd: "x",
    }));
    expect(formFields({ ...form, steps: many })).toEqual(["steps"]);
    expect(editFormSchema.safeParse(valid).success).toBe(false);
  });

  it("refuses the same labels and keys as the server schema", () => {
    expect(editFormSchema.safeParse({ ...form, correctLabel: "E" }).success).toBe(false);
    expect(
      editFormSchema.safeParse({ ...form, options: [...form.options].reverse() }).success,
    ).toBe(false);
  });
});

describe("PG kompleks edit", () => {
  const form = (variant: string, correct: boolean[]) => ({
    type: "complex_choice",
    variant,
    stemMd: "Soal",
    statements: correct.map((right, i) => ({
      textMd: `Pernyataan ${String(i)}`,
      correct: right,
    })),
    explanationMd: "Penjelasan",
    steps: [{ textMd: "Satu." }],
  });
  const parse = (raw: unknown) => editFormSchemaFor(raw).safeParse(raw);

  it("takes the truth values and no typed answer", () => {
    const parsed = parse(form("true_false", [true, false, true]));
    expect(parsed.success).toBe(true);
    expect(parsed.data).not.toHaveProperty("answerDisplayMd");
  });

  it("needs two right options on a multi_select, and keeps the variant's count", () => {
    const one = parse(form("multi_select", [true, false, false, false]));
    expect(one.error?.issues.map((issue) => issue.path.join("."))).toEqual([
      "statements",
    ]);
    expect(parse(form("multi_select", [true, true, false])).success).toBe(false);
    expect(parse(form("multi_select", [true, true, false, false])).success).toBe(true);
    expect(parse(form("agree", [true, false])).success).toBe(false);
  });
});

it("keeps the PG kompleks limits equal to the structural checks'", () => {
  const { max, minOptions, minStatements, minCorrect } = COMPLEX_LIMITS;
  expect(COMPLEX_EDIT_LIMITS).toEqual({ max, minOptions, minStatements, minCorrect });
});

describe("the form of an own question", () => {
  const rows = (texts: string[]) =>
    texts.map((textMd, i) => ({ label: "ABCD"[i], textMd }));
  const mc = {
    stemMd: "Akar dari x^2 = 16 adalah ...",
    options: rows(["2", "sqrt(16)", "3/4", "8"]),
    correctLabel: "B",
    answerDisplayMd: "",
    explanationMd: "Karena 4^2 = 16.",
    steps: [{ textMd: "Hitung sqrt(16)." }],
  };
  const parse = (raw: unknown) => editFormSchemaFor(raw, true).safeParse(raw);

  it("writes plain maths as formulas and takes the marked option as the answer", () => {
    expect(parse(mc).data).toMatchObject({
      stemMd: "Akar dari $x^2 = 16$ adalah ...",
      options: rows(["2", "$\\sqrt{16}$", "$\\frac{3}{4}$", "8"]),
      answerDisplayMd: "$\\sqrt{16}$",
      explanationMd: "Karena $4^2 = 16$.",
      steps: ["Hitung $\\sqrt{16}$."],
    });
  });

  it("converts the fields of the other types too", () => {
    const common = { stemMd: "Hitung 3/4.", explanationMd: "", steps: [] };
    expect(
      parse({
        ...common,
        type: "short_answer",
        answerDisplayMd: "3/4",
        unit: "cm",
        accepted: "6/8; 0,75",
      }).data,
    ).toMatchObject({
      answerDisplayMd: "$\\frac{3}{4}$",
      unit: "cm",
      accepted: ["$\\frac{6}{8}$", "0,75"],
    });
    expect(
      parse({
        ...common,
        type: "complex_choice",
        variant: "true_false",
        statements: ["x^2", "dua", "tiga"].map((textMd) => ({ textMd, correct: true })),
      }).data,
    ).toMatchObject({ statements: [{ textMd: "$x^2$" }, {}, {}] });
    expect(
      parse({
        ...common,
        type: "matching",
        premises: ["x^2", "x^3", "x^4"].map((textMd, i) => ({
          textMd,
          response: "ABC"[i],
        })),
        responses: ["3/4", "b", "c", "d"].map((textMd) => ({ textMd })),
      }).data,
    ).toMatchObject({
      premises: [{ textMd: "$x^2$" }, {}, {}],
      responses: [{ textMd: "$\\frac{3}{4}$" }, {}, {}, {}],
    });
    expect(
      parse({
        ...common,
        type: "essay",
        answerDisplayMd: "x^2",
        keyPoints: "Menulis x^2\nMenghitung 3/4",
      }).data,
    ).toMatchObject({
      answerDisplayMd: "$x^2$",
      keyPoints: ["Menulis $x^2$", "Menghitung $\\frac{3}{4}$"],
    });
  });

  it("takes the marked option of the answer tier of a two-tier question", () => {
    const two = {
      ...mc,
      type: "two_tier",
      reasonOptions: rows(["x^2", "b", "c", "d"]),
      reasonLabel: "A",
    };
    expect(parse(two).data).toMatchObject({
      answerDisplayMd: "$\\sqrt{16}$",
      reasonOptions: rows(["$x^2$", "b", "c", "d"]),
    });
  });

  it("checks the limits on the converted text", () => {
    const long = `${"a".repeat(EDIT_LIMITS.option - 4)} 3/4`;
    const parsed = parse({ ...mc, options: rows([long, "b", "c", "d"]) });
    expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toContain(
      "options.0.textMd",
    );
  });

  it("leaves a generated question as typed", () => {
    const raw = { ...mc, answerDisplayMd: "4" };
    expect(editFormSchemaFor(raw).safeParse(raw).data).toMatchObject({
      stemMd: mc.stemMd,
      answerDisplayMd: "4",
    });
  });
});
