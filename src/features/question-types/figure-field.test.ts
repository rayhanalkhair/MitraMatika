import { describe, expect, it } from "vitest";
import { mentionsFigure, questionTypes, typeDef, type BuiltQuestionType } from "./index";

const mc = (figure: unknown) => ({
  stem_md: "Jari-jari sebuah lingkaran $7$ cm. Kelilingnya adalah ....",
  options: [
    { label: "A", text_md: "22 cm", mistake_md: "Memakai setengah keliling." },
    { label: "B", text_md: "44 cm" },
    { label: "C", text_md: "154 cm", mistake_md: "Menghitung luas." },
    { label: "D", text_md: "14 cm", mistake_md: "Menghitung diameter." },
  ],
  correctLabel: "B",
  answer: { display_md: "44 cm", machine: "44" },
  explanation_md: "Keliling $= 2 \\pi r$.",
  steps: ["Tulis rumus keliling.", "Masukkan jari-jarinya."],
  verification_claims: [{ type: "numeric_eval", expression: "2*22/7*7", expected: "44" }],
  metadata: { difficulty: "sedang" },
  ...(figure === undefined ? {} : { figure }),
});

const checked = (figure: unknown) => {
  const question = typeDef("multiple_choice").aiSchema.parse(mc(figure));
  return {
    codes: typeDef("multiple_choice")
      .structuralChecks(question)
      .map((finding) => finding.code),
    stored: typeDef("multiple_choice").toVersion(question).figure,
  };
};

describe("a figure on a generated question", () => {
  it("is stored as the parsed spec", () => {
    const { codes, stored } = checked({
      kind: "circle",
      radius: { label: "7 cm" },
      svg: "<script/>",
    });
    expect(codes).toEqual([]);
    expect(stored).toEqual({ kind: "circle", radius: { label: "7 cm" } });
  });

  it("reads a figure written in another shape", () => {
    const { codes, stored } = checked({ kind: "circle", radius: "7 cm" });
    expect(codes).toEqual([]);
    expect(stored).toEqual({ kind: "circle", radius: { length: 7, label: "7 cm" } });
  });

  it("is absent when the model gives none", () => {
    for (const figure of [undefined, null]) {
      const { codes, stored } = checked(figure);
      expect(codes).toEqual([]);
      expect(stored).toBeNull();
    }
  });

  it("fails the question, not the batch, when it cannot be read", () => {
    const { codes, stored } = checked("<svg><script>alert(1)</script></svg>");
    expect(codes).toEqual(["figure_invalid"]);
    expect(stored).toBeNull();
  });

  it("fails the question when it disagrees with it", () => {
    expect(checked({ kind: "circle", radius: { label: "70 cm" } }).codes).toEqual([
      "figure_inconsistent",
    ]);
  });

  it("fails the question when the right angle is at a corner the figure lacks", () => {
    const figure = { kind: "triangle", points: ["A", "B", "C"], rightAngleAt: "D" };
    expect(checked(figure).codes).toEqual(["figure_inconsistent"]);
  });

  it("does not take its numbers from the wrong options", () => {
    expect(checked({ kind: "circle", radius: { label: "154 cm" } }).codes).toEqual([
      "figure_inconsistent",
    ]);
  });

  it("is read by every type's schema", () => {
    for (const type of Object.keys(questionTypes) as BuiltQuestionType[]) {
      const schema = typeDef(type).aiSchema;
      const probe = schema.safeParse({ figure: { kind: "nope" } });
      // Whatever else is missing, the figure itself is never the reason a question is refused.
      expect(probe.success).toBe(false);
      if (!probe.success) {
        expect(probe.error.issues.map((issue) => issue.path[0])).not.toContain("figure");
      }
    }
  });
});

describe("a stem that points back at a shape", () => {
  it.each([
    "Tentukan nilai $x$ pada segitiga ABC tersebut.",
    "Luas bangun datar tersebut adalah ....",
    "Besar sudut tersebut adalah ....",
    "Jika $x = 3$, hitung keliling persegi panjang tersebut.",
    "Sebuah segitiga siku-siku diketahui. Tentukan $x$ pada segitiga tersebut.",
    "Sebuah segitiga beralas $8$ cm. Hitung luas trapesium tersebut.",
  ])("needs its figure: %s", (stem) => {
    expect(mentionsFigure(stem)).toBe(true);
  });

  it.each([
    "Sebuah segitiga beralas $8$ cm dan tingginya $6$ cm. Luas segitiga tersebut adalah ....",
    "Sebuah tabung berjari-jari $7$ cm. Volume tabung tersebut adalah ....",
    "Diketahui segitiga ABC dengan $AB = 6$. Keliling segitiga ABC tersebut adalah ....",
    "Uang Rina $5.000$ rupiah. Sisa uang tersebut adalah ....",
  ])("stands without one: %s", (stem) => {
    expect(mentionsFigure(stem)).toBe(false);
  });
});
