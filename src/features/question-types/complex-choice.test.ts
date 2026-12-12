import { describe, expect, it } from "vitest";
import { evaluateClaim } from "@/features/verification";
import { complexChoiceType, isReviewableComplexChoiceBody } from "./complex-choice";
import type { Claim } from "./mc-schema";

const statement = (
  text_md: string,
  correct: boolean,
  check?: { expression: string; value: string },
) => ({
  text_md,
  correct,
  ...(correct ? {} : { mistake_md: "Salah hitung." }),
  ...(check ? { check } : {}),
});

const SAMPLE = {
  stem_md: "Sebuah persegi bersisi 5 cm.",
  statements: [
    statement("Luasnya 25 cm².", true, { expression: "5^2", value: "25" }),
    statement("Kelilingnya 25 cm.", false, { expression: "4*5", value: "25" }),
    statement("Keempat sisinya sama panjang.", true),
    statement("Diagonalnya 5 cm.", false, { expression: "5*sqrt(2)", value: "5" }),
  ],
  explanation_md: "Gunakan rumus persegi.",
  steps: ["Hitung luas dan keliling."],
  metadata: { difficulty: "sedang" },
};

const parse = (patch: Record<string, unknown> = {}) =>
  complexChoiceType.aiSchema.parse({ ...SAMPLE, variant: "true_false", ...patch });

const codes = (patch: Record<string, unknown>) =>
  complexChoiceType.structuralChecks(parse(patch)).map((finding) => finding.code);

describe("the stored version", () => {
  it.each([
    ["multi_select", "A, C", "A dan C"],
    [
      "true_false",
      "benar,salah,benar,salah",
      "(1) Benar, (2) Salah, (3) Benar, (4) Salah",
    ],
    [
      "agree",
      "sesuai,tidak sesuai,sesuai,tidak sesuai",
      "(1) Sesuai, (2) Tidak sesuai, (3) Sesuai, (4) Tidak sesuai",
    ],
  ] as const)(
    "works out the key of %s from the statements",
    (variant, machine, display) => {
      const columns = complexChoiceType.toVersion(parse({ variant }));
      expect(columns.answer).toEqual({
        display_md: display,
        machine: machine.replace(", ", ","),
      });
      expect(columns.options).toEqual([]);
      const body = complexChoiceType.fromVersion(columns);
      expect(body.variant).toBe(variant);
      expect(isReviewableComplexChoiceBody(body)).toBe(true);
      expect(body.statements).toHaveLength(4);
      // A note belongs to a wrong statement only.
      expect(body.statements?.[0]).toEqual({ textMd: "Luasnya 25 cm².", correct: true });
      expect(body.statements?.[1]?.mistakeMd).toBe("Salah hitung.");
    },
  );

  it("writes one claim for every statement, unchecked ones included", () => {
    const claims = complexChoiceType.toVersion(parse()).verificationClaims as Claim[];
    expect(claims.map((claim) => evaluateClaim(claim).status)).toEqual([
      "pass",
      "pass",
      "unsupported",
      "pass",
    ]);
  });

  it("is not reviewable when the stored statements cannot be read", () => {
    const columns = complexChoiceType.toVersion(parse());
    const body = complexChoiceType.fromVersion({ ...columns, parts: null });
    expect(isReviewableComplexChoiceBody(body)).toBe(false);
  });

  it("drops a computation it cannot read and keeps the statement", () => {
    const question = parse({
      statements: [
        {
          ...SAMPLE.statements[0],
          check: { expression: "5^2", value: "25", relation: "≈" },
        },
        ...SAMPLE.statements.slice(1),
      ],
    });
    expect(question.statements[0].check).toBeUndefined();
  });
});

describe("structural checks", () => {
  it("accepts the sample as benar-salah and as multi_select", () => {
    expect(codes({})).toEqual([]);
    expect(codes({ variant: "multi_select" })).toEqual([]);
  });

  it("needs four options and two correct ones on multi_select", () => {
    const three = SAMPLE.statements.slice(0, 3);
    expect(codes({ variant: "multi_select", statements: three })).toContain(
      "statement_count",
    );
    expect(codes({ statements: three })).toEqual([]);
    const one = SAMPLE.statements.map((s, i) =>
      i === 2 ? { ...s, correct: false, mistake_md: "Keliru." } : s,
    );
    expect(codes({ variant: "multi_select", statements: one })).toContain(
      "correct_count",
    );
    expect(codes({ statements: one })).toEqual([]);
  });

  it("refuses a multi_select with nothing to leave out", () => {
    const all = SAMPLE.statements.map((s) => ({ ...s, correct: true }));
    expect(codes({ variant: "multi_select", statements: all })).toContain(
      "correct_count",
    );
  });

  it("catches a repeated statement, a missing note and an over-long text", () => {
    const repeated = [...SAMPLE.statements.slice(0, 3), SAMPLE.statements[0]];
    expect(codes({ statements: repeated })).toContain("options_not_distinct");
    const bare = SAMPLE.statements.map(({ text_md, correct }) => ({ text_md, correct }));
    expect(codes({ statements: bare })).toContain("mistake_note_missing");
    expect(complexChoiceType.contentChecks(parse({ statements: bare }))).toEqual([]);
    const long = [statement("x".repeat(400), true), ...SAMPLE.statements.slice(1)];
    expect(codes({ statements: long })).toContain("length_out_of_bounds");
  });

  it("finds two options of the same value on multi_select", () => {
    const same = [
      statement("0,5", true),
      statement("0,50", true),
      statement("2", false),
      statement("3", false),
    ];
    expect(codes({ variant: "multi_select", statements: same })).toContain(
      "options_not_distinct",
    );
  });
});

describe("key parts and search", () => {
  it("gives every statement an equal share", () => {
    const body = complexChoiceType.fromVersion(complexChoiceType.toVersion(parse()));
    const parts = complexChoiceType.keyParts(body, 4);
    expect(parts.map((part) => part.points)).toEqual([1, 1, 1, 1]);
    expect(parts[1].answerMd).toBe("(2) Salah");
  });

  it("searches the statements", () => {
    const columns = complexChoiceType.toVersion(parse());
    expect(complexChoiceType.searchText(columns)).toContain("Kelilingnya 25 cm.");
  });
});

describe("a computation counts only when it is about its statement", () => {
  const claimOf = (text_md: string, value: string, expression = "5+6") => {
    const columns = complexChoiceType.toVersion(
      parse({
        statements: [
          statement(text_md, true, { expression, value }),
          ...SAMPLE.statements.slice(1),
        ],
      }),
    );
    return (columns.verificationClaims as Claim[])[0];
  };

  it("drops a value the statement does not name", () => {
    const claim = claimOf("Hasilnya 12.", "11");
    expect(claim).toEqual({ type: "statement_truth", index: 0, truth: true });
    expect(evaluateClaim(claim).status).toBe("unsupported");
  });

  it.each([
    ["Hasilnya 11.", "11", "11"],
    ["Harganya Rp1.000.", "1.000", "1000"],
    ["Panjangnya $1{,}125$ m.", "1.125", "1.125"],
    ["Peluangnya $\\frac{3}{4}$.", "3/4", "3/4"],
    ["Diskonnya 50%.", "0.5", "0.5"],
    ["Massanya $2 \\times 10^{-3}$ kg.", "2*10^-3", "2*10^-3"],
    ["Suhunya −4 derajat.", "-4", "-4"],
  ])("keeps the value of %s", (text, value, stored) => {
    expect(claimOf(text, value)).toMatchObject({ expression: "5+6", value: stored });
  });
});

it("keeps an algebraic value the statement writes, and drops one it does not", () => {
  const claimOf = (text_md: string) =>
    (
      complexChoiceType.toVersion(
        parse({
          statements: [
            {
              text_md,
              correct: true,
              check: { expression: "2*x+3*x", value: "5*x", variables: ["x"] },
            },
            ...SAMPLE.statements.slice(1),
          ],
        }),
      ).verificationClaims as Claim[]
    )[0];
  expect(claimOf("Bentuk sederhananya $5x$.")).toMatchObject({ value: "5*x" });
  expect(claimOf("Bentuk itu dapat disederhanakan.")).not.toHaveProperty("value");
});

describe("a value that is only part of a statement's answer", () => {
  const claimOf = (text_md: string, value: string, variables?: string[]) =>
    (
      complexChoiceType.toVersion(
        parse({
          statements: [
            {
              text_md,
              correct: true,
              check: { expression: "5+6", value, ...(variables ? { variables } : {}) },
            },
            ...SAMPLE.statements.slice(1),
          ],
        }),
      ).verificationClaims as Claim[]
    )[0];

  it.each([
    ["Persegi bersisi 7 cm kelilingnya 28 cm.", "7"],
    ["Titik potongnya $(3, 0)$.", "3"],
    ["Titik potongnya $(3, 0)$.", "0"],
    ["Penyelesaiannya $x = 2$ atau $x = 5$.", "5"],
    ["Akarnya adalah 2 dan 5.", "5"],
    ["Panjang diagonalnya $5\\sqrt{2}$ cm.", "5"],
    ["Bentuk sederhananya $5x$.", "5"],
    ["Hasilnya $2 + 9$.", "9"],
    ["Hasilnya adalah 11 lebihnya dari 4.", "11"],
    ["Perbandingannya 3 : 4.", "4"],
  ])("does not verify %s by %s", (text, value) => {
    expect(claimOf(text, value)).not.toHaveProperty("value");
  });

  it.each([
    ["Luas persegi bersisi 5 cm adalah 25 cm².", "25"],
    ["Jika $x = 3$, maka $y = 7$.", "7"],
    ["Jika $a = 2$ dan $b = 3$, maka $a + b = 5$.", "5"],
    ["Kelilingnya sebesar 20 cm.", "20"],
    ["Harga 3 buku ialah Rp12.000.", "12000"],
    ["Kecepatannya 60 km per jam.", "60"],
    ["Persegi bersisi 7 cm kelilingnya 28 cm.", "28"],
    ["Nilai $2x$ sama dengan 2,5.", "2.5"],
  ])("still verifies %s by %s", (text, value) => {
    expect(claimOf(text, value)).toHaveProperty("value");
  });

  it.each([
    ["Bentuk itu sama dengan $2x + 5x$.", "5*x"],
    ["Bentuk sederhananya $5x + 1$.", "5*x"],
  ])("does not verify %s by the expression %s", (text, value) => {
    expect(claimOf(text, value, ["x"])).not.toHaveProperty("value");
  });
});

describe("ordinary statements, and words that are not the answer", () => {
  const claimOf = (text_md: string, value: string, relation?: string) =>
    (
      complexChoiceType.toVersion(
        parse({
          statements: [
            {
              text_md,
              correct: true,
              check: { expression: "5+6", value, ...(relation ? { relation } : {}) },
            },
            ...SAMPLE.statements.slice(1),
          ],
        }),
      ).verificationClaims as Claim[]
    )[0];

  it.each([
    ["Hasil dari $5 \\times 6$ adalah $30$.", "30"],
    ["Nilai $3^2$ adalah $9$.", "9"],
    ["20% dari 50 adalah 10.", "10"],
    ["Keliling persegi dengan sisi 7 adalah 28 cm.", "28"],
    ["Nilai $x$ yang memenuhi $2x+3=7$ adalah 2.", "2"],
    ["Gradien garis $y = 2x + 1$ adalah 2.", "2"],
    ["Hasilnya $-\\frac{1}{2}$.", "-1/2"],
    ["Harganya Rp 12.000,-.", "12000"],
  ])("verifies %s by %s", (text, value) => {
    expect(claimOf(text, value)).toHaveProperty("value");
  });

  it.each([
    ["Persegi yang luasnya 25 cm² memiliki keliling lebih besar dari luasnya.", "25"],
    ["Bilangan 12 habis dibagi empat.", "12"],
    ["Gradien garis tersebut bukan 2.", "2"],
    ["Panjang sisinya adalah akar 2.", "2"],
    ["Luas lingkaran itu kurang dari 154 cm².", "154"],
    ["Luasnya sekitar 154 cm².", "154"],
  ])("does not verify %s by %s", (text, value) => {
    expect(claimOf(text, value)).not.toHaveProperty("value");
  });

  it("verifies a comparison or a denial by the relation that says it", () => {
    expect(claimOf("Luasnya kurang dari 154 cm².", "154", "<")).toHaveProperty("value");
    expect(claimOf("Gradiennya bukan 2.", "2", "!=")).toHaveProperty("value");
  });
});

describe("a comparison and a condition", () => {
  const claimOf = (text_md: string, value: string, relation: string) =>
    (
      complexChoiceType.toVersion(
        parse({
          statements: [
            {
              text_md,
              correct: true,
              check: { expression: "5+6", value, relation },
            },
            ...SAMPLE.statements.slice(1),
          ],
        }),
      ).verificationClaims as Claim[]
    )[0];

  it.each([
    ["Nilai x lebih dari 5.", "5", ">"],
    ["Nilai x kurang dari 5.", "5", "<"],
    ["Nilai x lebih besar dari atau sama dengan 5.", "5", ">="],
    ["Nilai x kurang dari atau sama dengan 5.", "5", "<="],
    ["Banyaknya siswa paling sedikit 5.", "5", ">="],
    ["Banyaknya siswa paling banyak 5 orang.", "5", "<="],
    ["Jadi $x \\geq 5$.", "5", ">="],
    ["Jadi $x < 5$.", "5", "<"],
  ])("verifies %s as %s %s", (text, value, relation) => {
    expect(claimOf(text, value, relation)).toHaveProperty("value");
  });

  it.each([
    ["Nilai x lebih dari 5.", "5", "<"],
    ["Nilai x kurang dari 5.", "5", ">"],
    ["Nilai x lebih besar dari atau sama dengan 5.", "5", "="],
    ["Nilai x kurang dari atau sama dengan 5.", "5", "="],
    ["Jadi $x \\geq 5$.", "5", "<"],
    ["Jadi $x > 5$.", "5", "="],
    ["Keliling persegi itu 30 cm jika panjang sisinya 5 cm.", "5", "="],
    ["Kelilingnya 30 cm jika sisinya adalah 5 cm.", "5", "="],
    ["Hasil dari 20 dikurangi setengahnya 10.", "10", "="],
    ["Panjang $y = 7$ jika $x = 3$.", "3", "="],
  ])("does not verify %s as %s %s", (text, value, relation) => {
    expect(claimOf(text, value, relation)).not.toHaveProperty("value");
  });
});
