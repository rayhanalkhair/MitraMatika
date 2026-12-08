import { describe, expect, it } from "vitest";
import { questionJson } from "@/features/generation";
import { arrangeOptions } from "./arrange-options";
import { multipleChoiceQuestionSchema, type MultipleChoiceQuestion } from "./mc-schema";
import { shuffleQuestionOptions } from "./mc-shuffle";

const make = (
  texts: string[],
  correctLabel = "A",
  patch: Record<string, unknown> = {},
): MultipleChoiceQuestion =>
  multipleChoiceQuestionSchema.parse({
    ...questionJson(3),
    options: texts.map((text_md, i) => ({
      label: "ABCD"[i],
      text_md,
      mistake_md: `Catatan ${text_md}`,
    })),
    correctLabel,
    ...patch,
  });

const texts = (q: MultipleChoiceQuestion) => q.options.map((o) => o.text_md);
const keyText = (q: MultipleChoiceQuestion) =>
  q.options.find((o) => o.label === q.correctLabel)?.text_md;

describe("arrangeOptions: numbers go smallest first (D-052)", () => {
  it.each([
    ["integers and negatives", ["4", "-12", "0", "-3"], ["-12", "-3", "0", "4"]],
    [
      "decimals with a comma",
      ["1,5", "0,75", "1.250", "2"],
      ["0,75", "1,5", "2", "1.250"],
    ],
    [
      "fractions",
      [String.raw`$\frac{3}{4}$`, "1/8", String.raw`$-\frac{1}{2}$`, "1"],
      [String.raw`$-\frac{1}{2}$`, "1/8", String.raw`$\frac{3}{4}$`, "1"],
    ],
    [
      "one unit",
      ["15 cm", "9 cm", "12 cm", "100 cm"],
      ["9 cm", "12 cm", "15 cm", "100 cm"],
    ],
    [
      "prices",
      ["Rp15.000", "Rp9.500", "Rp12.000", "Rp100.000"],
      ["Rp9.500", "Rp12.000", "Rp15.000", "Rp100.000"],
    ],
  ])("%s", (_name, given, sorted) => {
    for (const label of ["A", "B", "C", "D"]) {
      const question = make(given, label);
      const out = arrangeOptions(question, 7);
      expect(texts(out)).toEqual(sorted);
      expect(out.options.map((o) => o.label)).toEqual(["A", "B", "C", "D"]);
      expect(keyText(out)).toBe(keyText(question));
      // The note travels with its option.
      for (const option of out.options) {
        expect(option.mistake_md).toBe(`Catatan ${option.text_md}`);
      }
    }
  });

  it("reorders the choice claim with the options", () => {
    const question = make(["8", "5", "7", "6"], "D", {
      verification_claims: [
        {
          type: "choice_matches_answer",
          options: ["8", "5", "7", "6"],
          markedIndex: 3,
          answer: "6",
        },
      ],
    });
    expect(arrangeOptions(question, 1).verification_claims[0]).toMatchObject({
      options: ["5", "6", "7", "8"],
      markedIndex: 1,
    });
  });

  it("keeps a pinned option last and sorts the others", () => {
    const out = arrangeOptions(make(["9", "3", "Semua jawaban salah", "6"], "A"), 1);
    expect(texts(out)).toEqual(["3", "6", "9", "Semua jawaban salah"]);
    expect(out.correctLabel).toBe("C");
  });

  it.each([
    ["words", ["Persegi", "Segitiga", "Trapesium", "Lingkaran"]],
    ["mixed text and numbers", ["2", "x + 1", "3", "4"]],
    ["different units", ["2 m", "150 cm", "3 m", "4 m"]],
    ["a unit on some only", ["2", "3 cm", "4", "5"]],
  ])("shuffles %s as before", (_name, given) => {
    for (let seed = 0; seed < 10; seed += 1) {
      const question = make(given, "B");
      expect(arrangeOptions(question, seed)).toEqual(
        shuffleQuestionOptions(question, seed),
      );
    }
  });

  it("sorts when a note says 'salah' near a letter that names a thing in the story", () => {
    const question = make(["8", "5", "7", "6"], "A");
    question.options[1].mistake_md = "Salah memilih Paket B.";
    expect(texts(arrangeOptions(question, 1))).toEqual(["5", "6", "7", "8"]);
  });

  it("leaves a question that names an option letter as the model wrote it", () => {
    const question = make(["8", "5", "7", "6"], "A", {
      explanation_md: "Jadi jawaban yang benar adalah A.",
    });
    expect(arrangeOptions(question, 1)).toEqual(question);
  });

  it("leaves a question whose mistake note names an option letter", () => {
    const question = make(["8", "5", "7", "6"], "A");
    question.options[1].mistake_md = "Sama seperti pilihan C tanpa satuan.";
    expect(arrangeOptions(question, 1)).toEqual(question);
  });
});
