import { describe, expect, it } from "vitest";
import {
  answerRulesSchema,
  DEFAULT_ANSWER_RULES,
  keyRuleSentence,
  paperRoundingSentence,
  paperUnitNote,
  parseAnswerRules,
  readAmount,
  statedPlaces,
  type AnswerRules,
} from "./answer-rules";

const exact: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };
const round = (places: 0 | 1 | 2 | 3): AnswerRules => ({
  exactness: { kind: "round", places },
  unit: "required",
});
const within = (amount: string): AnswerRules => ({
  exactness: { kind: "tolerance", amount },
  unit: "optional",
});

describe("reading a stored rule", () => {
  it("reads every kind", () => {
    for (const rules of [exact, round(0), round(3), within("0.5"), within("12")]) {
      expect(parseAnswerRules(rules)).toEqual(rules);
    }
  });

  it.each([
    null,
    undefined,
    "exact",
    {},
    { unit: "cm" },
    { exactness: { kind: "exact" } },
    { exactness: { kind: "round", places: 4 }, unit: "required" },
    { exactness: { kind: "round", places: 1.5 }, unit: "required" },
    { exactness: { kind: "exact" }, unit: "cm" },
    within("0"),
    within("0.000"),
    within("-1"),
    within("0,5"),
    within(".5"),
    within("1e3"),
    within("1234567890123"),
    within(""),
  ])("has no rule for %o", (raw) => {
    expect(parseAnswerRules(raw)).toBeNull();
  });

  it("takes an amount of 12 characters", () => {
    expect(answerRulesSchema.safeParse(within("123456789012")).success).toBe(true);
  });

  it("starts from an exact answer with its unit", () => {
    expect(DEFAULT_ANSWER_RULES).toEqual(exact);
  });
});

describe("the sentence in the key", () => {
  it.each<[AnswerRules, string | null, string]>([
    [exact, null, "Jawaban harus tepat."],
    [exact, "cm", "Jawaban harus tepat. Satuan wajib ditulis: cm."],
    [round(0), null, "Dibulatkan ke satuan terdekat."],
    [round(2), "  ", "Dibulatkan sampai 2 desimal."],
    [within("0.5"), "cm", "Boleh selisih sampai 0,5. Satuan tidak wajib ditulis."],
  ])("says %o with unit %s", (rules, unit, sentence) => {
    expect(keyRuleSentence(rules, unit)).toBe(sentence);
  });

  // The paper asks for the unit without naming it, so the key does.
  it.each([
    ["cm^2", "cm²"],
    ["$\\text{cm}^{3}$", "cm³"],
    ["$\\mathrm{m}^2$", "m²"],
    ["km/jam", "km/jam"],
    ["$^\\circ$", "°"],
    ["\\%", "%"],
    [" ekor ", "ekor"],
  ])("names the unit %s as %s", (unit, name) => {
    expect(keyRuleSentence(exact, unit)).toBe(
      `Jawaban harus tepat. Satuan wajib ditulis: ${name}.`,
    );
  });

  it("does not print a unit that only a formula can show", () => {
    for (const unit of ["$\\frac{m}{s}$", "m^4", "x_1"]) {
      expect(keyRuleSentence(exact, unit)).toBe(
        "Jawaban harus tepat. Satuan wajib ditulis.",
      );
    }
  });

  it("is none without a rule", () => {
    expect(keyRuleSentence(null, "cm")).toBeNull();
  });
});

describe("what the paper states", () => {
  it.each([
    "Toko terdekat berjarak 22 km, ditempuh 3 kali. Berapa rata-ratanya?",
    "Berapa jarak rata-rata ke pelabuhan terdekat?",
    "Gunakan pembulatan π dua desimal. Berapa kelilingnya?",
    "Panjangnya, dibulatkan ke satuan terdekat, 22 cm. Berapa sepertiganya?",
  ])(
    "still asks for the rounding when the question rounds something else: %s",
    (stem) => {
      expect(paperRoundingSentence(round(2), stem)).toBe("Bulatkan sampai 2 desimal.");
    },
  );

  it("names the rounding only when the question does not", () => {
    const stem = "Hitung luas lingkaran.";
    expect(paperRoundingSentence(round(2), stem)).toBe("Bulatkan sampai 2 desimal.");
    expect(paperRoundingSentence(round(0), stem, undefined)).toBe(
      "Bulatkan ke satuan terdekat.",
    );
    expect(paperRoundingSentence(round(1), "Bulatkan hasilnya.")).toBeNull();
    expect(paperRoundingSentence(round(1), stem, "Lakukan pembulatan.")).toBeNull();
    expect(paperRoundingSentence(round(1), "Hitung ke meter terdekat.")).toBeNull();
    expect(paperRoundingSentence(round(1), "Bulatkan ke puluhan terdekat.")).toBeNull();
  });

  it("says nothing about an exact answer or a tolerance", () => {
    expect(paperRoundingSentence(exact, "Hitung.")).toBeNull();
    expect(paperRoundingSentence(within("1"), "Hitung.")).toBeNull();
    expect(paperRoundingSentence(null, "Hitung.")).toBeNull();
  });

  it("asks for the unit when the rule requires one the question has", () => {
    expect(paperUnitNote(exact, "cm")).toBe("(tulis satuannya)");
    expect(paperUnitNote(exact, "")).toBeNull();
    expect(paperUnitNote(exact, null)).toBeNull();
    expect(paperUnitNote(within("1"), "cm")).toBeNull();
    expect(paperUnitNote(null, "cm")).toBeNull();
  });
});

describe("the rounding a question states", () => {
  it.each([
    ["Bulatkan ke satuan terdekat.", 0],
    ["Bulatkan ke bilangan bulat terdekat.", 0],
    ["Bulatkan jawabanmu sampai satu desimal.", 1],
    ["Bulatkan ke persepuluhan terdekat.", 1],
    ["Hasilnya dibulatkan hingga 2 tempat desimal.", 2],
    ["Bulatkan sampai dua angka di belakang koma.", 2],
    ["Bulatkan sampai $2$ angka desimal.", 2],
    ["Bulatkan ke seperseratus terdekat.", 2],
    ["Bulatkan sampai 3 angka belakang koma.", 3],
    ["Hitung rata-ratanya (dibulatkan sampai satu desimal).", 1],
    ["Berapa tingginya jika dibulatkan ke satuan terdekat?", 0],
    ["Tulis jawabanmu ke persepuluhan terdekat.", 1],
    ["Gunakan pembulatan dua desimal.", 2],
  ])("%s is %i", (text, places) => {
    expect(statedPlaces(text)).toBe(places);
  });

  it.each([
    "Hitung rata-ratanya.",
    "Bilangan itu punya dua angka di belakang koma.",
    "Bulatkan ke puluhan terdekat.",
    "Bulatkan sampai 12 desimal.",
    "Bulatkan sampai satu desimal, lalu sampai dua desimal.",
    "Gunakan pembulatan π dua desimal.",
    "Gunakan nilai $\\pi$ yang dibulatkan sampai dua desimal.",
    "Tinggi Andi, dibulatkan ke satuan terdekat, adalah 160 cm. Berapa tinggi adiknya?",
  ])("nothing certain in: %s", (text) => {
    expect(statedPlaces(text)).toBeNull();
  });

  it("reads the stimulus beside the stem", () => {
    expect(statedPlaces("Hitung luasnya.", "Bulatkan sampai satu desimal.")).toBe(1);
    expect(statedPlaces("Hitung luasnya.", null, undefined)).toBeNull();
  });
});

describe("reading a typed amount", () => {
  it.each([
    ["0,5", "0.5"],
    ["0.5", "0.5"],
    [" 2 ", "2"],
    ["007", "7"],
    ["00,5", "0.5"],
    ["0,50", "0.50"],
    ["1.000", "1000"],
    ["1.000.000", "1000000"],
    ["1.234,5", "1234.5"],
    ["1,000", "1.000"],
    ["0.500", "0.500"],
    ["123456789012", "123456789012"],
  ])("reads %j as %s", (typed, stored) => {
    expect(readAmount(typed)).toBe(stored);
  });

  it.each([
    "",
    "  ",
    "0",
    "0,00",
    "-1",
    "+1",
    ",5",
    "5,",
    "1 000",
    "1,000.5",
    "1.00.000",
    "1e3",
    "1/2",
    "dua",
    "1234567890123",
  ])("has no amount for %j", (typed) => {
    expect(readAmount(typed)).toBeNull();
  });
});
