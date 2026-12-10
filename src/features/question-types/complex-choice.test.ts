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
