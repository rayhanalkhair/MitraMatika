import { describe, expect, it } from "vitest";
import { questionTypes, typeDef, type BuiltQuestionType } from "./index";

const codes = (
  stem: string,
  extra: { figure?: unknown; type?: BuiltQuestionType; inSet?: boolean } = {},
) => {
  const type = typeDef(extra.type ?? "multiple_choice");
  const question = {
    stem_md: stem,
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
    verification_claims: [{ type: "numeric_eval", expression: "2*22", expected: "44" }],
    metadata: { difficulty: "sedang" },
    ...(extra.figure === undefined ? {} : { figure: extra.figure }),
  };
  return type
    .structuralChecks(type.aiSchema.parse(question), { inSet: extra.inSet })
    .map((finding) => finding.code);
};

describe("a question that sends the reader to a picture that is not there", () => {
  it.each([
    "Perhatikan gambar! Jari-jarinya $7$ cm.",
    "Perhatikan  Gambar berikut.",
    "Lingkaran pada gambar berikut berjari-jari $7$ cm.",
    "Gambar di bawah ini berjari-jari $7$ cm.",
    "Seperti gambar di atas, jari-jarinya $7$ cm.",
    "Gambar di samping berjari-jari $7$ cm.",
    "Lingkaran pada gambar berjari-jari $7$ cm.",
    "Perhatikan gambar di atas karton. Jari-jarinya $7$ cm.",
    "Seperti gambar di atas. Jari-jarinya $7$ cm.",
    "Lingkaran pada gambar berjari-jari $7$ cm. Perbandingan umur Ani dan Budi $2:3$.",
  ])("fails the structural checks: %s", (stem) => {
    expect(codes(stem)).toContain("figure_missing");
  });

  it.each([
    "Jari-jari sebuah lingkaran $7$ cm.",
    "Rina menggambar di atas kertas sebuah lingkaran berjari-jari $7$ cm.",
    "Perhatikan pernyataan berikut tentang lingkaran.",
    "Tinggi rumah pada gambar denah $7$ cm dengan skala $1:100$.",
    "Tinggi rumah pada gambar berskala $1:100$ adalah $7$ cm.",
    "Tinggi rumah pada gambar $7$ cm dengan perbandingan $1 : 100$.",
    "Tinggi rumah pada gambar 7 cm dengan perbandingan 1:100.",
    "Sebuah foto berukuran $3$ cm diletakkan pada karton, sehingga gambar di atas karton itu dikelilingi sisa $2$ cm.",
    "Lebar gambar di atas selembar kertas adalah $7$ cm.",
    "Perhatikan gambar berikut.\n\n| r | K |\n|---|---|\n| 7 | ? |",
  ])("is not found in: %s", (stem) => {
    expect(codes(stem)).not.toContain("figure_missing");
  });

  it("is not found when the question has a figure, readable or not", () => {
    const stem = "Perhatikan gambar berikut. Jari-jarinya $7$ cm.";
    expect(codes(stem, { figure: { kind: "circle", radius: "7 cm" } })).not.toContain(
      "figure_missing",
    );
    expect(codes(stem, { figure: "?" })).toEqual(["figure_invalid"]);
  });

  it("is not looked for in a stimulus set, whose stimulus may hold the picture", () => {
    expect(codes("Perhatikan gambar.", { inSet: true })).not.toContain("figure_missing");
  });

  it("is looked for on every type", () => {
    for (const type of Object.keys(questionTypes) as BuiltQuestionType[]) {
      const findings = questionTypes[type].structuralChecks;
      const bare = {
        stem_md: "Perhatikan gambar.",
        options: [],
        reason: { options: [] },
        statements: [],
        premises: [],
        responses: [],
        key_points: [],
        accepted: [],
        steps: [],
        answer: { display_md: "1", machine: "1" },
        explanation_md: "",
      };
      expect(
        (findings as (ai: unknown) => { code: string }[])(bare).map((f) => f.code),
        type,
      ).toContain("figure_missing");
    }
  });

  it("is not looked for in a teacher's edit", () => {
    const type = typeDef("multiple_choice");
    const edited = {
      stem_md: "Perhatikan gambar.",
      options: [
        { label: "A", text_md: "1" },
        { label: "B", text_md: "2" },
      ],
      correctLabel: "A",
      answer: { display_md: "1", machine: "1" },
      explanation_md: "",
      steps: ["x"],
    };
    expect(type.contentChecks(edited as never).map((f) => f.code)).not.toContain(
      "figure_missing",
    );
  });
});
