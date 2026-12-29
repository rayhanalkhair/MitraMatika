import { describe, expect, it } from "vitest";
import { verifyClaims, type Claim } from "@/features/verification";
import { matchingQuestionSchema, matchingType } from "./index";

const SAMPLE = {
  stem_md: "Jodohkan setiap operasi dengan hasilnya.",
  pairs: [
    {
      premise_md: "$3 + 3$",
      response_md: "6",
      check: { expression: "3+3", value: "6" },
    },
    {
      premise_md: "$2 \\times 5$",
      response_md: "10",
      check: { expression: "2*5", value: "10" },
    },
    {
      premise_md: "$9 - 7$",
      response_md: "2",
      check: { expression: "9-7", value: "2" },
    },
  ],
  extras: ["8"],
  explanation_md: "Hitung satu per satu.",
  steps: ["Hitung setiap operasi."],
  metadata: { difficulty: "sedang" },
};

const parse = (patch: object = {}) =>
  matchingQuestionSchema.parse({ ...SAMPLE, ...patch });
const codes = (question: ReturnType<typeof parse>) =>
  matchingType.structuralChecks(question).map((finding) => finding.code);
const pair = (premise: string, response: string) => ({
  premise_md: premise,
  response_md: response,
});

// What each premise is matched with, as texts: the order of either side does not matter.
const matched = (question: ReturnType<typeof parse>) =>
  new Map(question.premises.map((p) => [p.text_md, question.responses[p.response]]));

describe("menjodohkan entry", () => {
  it("reads the model's pairs and extras as premises and responses", () => {
    const question = parse();
    expect(question.premises.map((p) => p.text_md)).toEqual([
      "$3 + 3$",
      "$2 \\times 5$",
      "$9 - 7$",
    ]);
    expect(question.responses).toEqual(["6", "10", "2", "8"]);
    expect(question.premises.map((p) => p.response)).toEqual([0, 1, 2]);
    expect(codes(question)).toEqual([]);
  });

  it("stores letters for the pairs and works the key out from them", () => {
    const columns = matchingType.toVersion(parse());
    expect(columns.options).toEqual([]);
    expect(columns.answer).toEqual({
      display_md: "(1) A, (2) B, (3) C",
      machine: "A,B,C",
    });
    expect(columns.parts).toEqual({
      premises: [
        { text_md: "$3 + 3$", response: "A" },
        { text_md: "$2 \\times 5$", response: "B" },
        { text_md: "$9 - 7$", response: "C" },
      ],
      responses: ["6", "10", "2", "8"],
    });
    const body = matchingType.fromVersion(columns);
    expect(body.premises).toEqual([
      { textMd: "$3 + 3$", response: "A" },
      { textMd: "$2 \\times 5$", response: "B" },
      { textMd: "$9 - 7$", response: "C" },
    ]);
    expect(body.responses).toEqual(["6", "10", "2", "8"]);
  });

  it("reads a damaged row as incomplete, never throwing", () => {
    const body = matchingType.fromVersion({
      stemMd: "Soal",
      options: null,
      answer: null,
      explanationMd: "",
      steps: null,
      parts: { premises: "x", responses: [1] },
    });
    expect(body).toMatchObject({ premises: null, responses: null, steps: null });
  });

  it("asks for 3 to 6 premises", () => {
    const two = [pair("a1", "1"), pair("a2", "2")];
    const seven = Array.from({ length: 7 }, (_, i) =>
      pair(`p${String(i)}`, String(i + 20)),
    );
    expect(codes(parse({ pairs: two }))).toContain("statement_count");
    expect(codes(parse({ pairs: seven }))).toContain("statement_count");
  });

  it("asks for one or two extra responses", () => {
    expect(codes(parse({ extras: [] }))).toContain("response_count");
    expect(codes(parse({ extras: ["8", "9", "11"] }))).toContain("response_count");
    expect(codes(parse({ extras: ["8", "9"] }))).toEqual([]);
  });

  it("refuses a pairing that is not one-to-one", () => {
    const question = parse();
    const shared = {
      ...question,
      premises: question.premises.map((p) => ({ ...p, response: 0 })),
    };
    expect(codes(shared)).toContain("pairing_not_one_to_one");
    const outside = {
      ...question,
      premises: question.premises.map((p, i) => ({ ...p, response: i + 7 })),
    };
    expect(codes(outside)).toContain("pairing_not_one_to_one");
  });

  it("refuses two responses or two premises of one value", () => {
    expect(codes(parse({ extras: ["6,0"] }))).toContain("options_not_distinct");
    const twice = [pair("x", "1"), pair("x", "2"), pair("y", "3")];
    expect(codes(parse({ pairs: twice }))).toContain("options_not_distinct");
  });

  it("has one claim for every pair, and catches a wrong one", () => {
    const claims = (question: ReturnType<typeof parse>) =>
      matchingType.toVersion(question).verificationClaims as Claim[];
    expect(verifyClaims(claims(parse())).results.map((r) => r.status)).toEqual([
      "pass",
      "pass",
      "pass",
    ]);
    const swapped = parse();
    swapped.premises[0].response = 1;
    swapped.premises[1].response = 0;
    // The computations name the right values, so they no longer cover the swapped responses.
    expect(verifyClaims(claims(swapped)).results.map((r) => r.status)).toEqual([
      "unsupported",
      "unsupported",
      "pass",
    ]);
    const wrong = parse({
      pairs: [
        {
          premise_md: "$3 + 3$",
          response_md: "7",
          check: { expression: "3+3", value: "7" },
        },
        ...SAMPLE.pairs.slice(1),
      ],
    });
    expect(verifyClaims(claims(wrong)).results[0].status).toBe("fail");
  });

  it.each([
    ["a point", "(3, 5)", { expression: "2*2+1", value: "5" }],
    ["a longer term", "$12x$", { expression: "x+x", value: "2x", variables: ["x"] }],
    ["a sum", "$4x + 7$", { expression: "x+3*x", value: "4x", variables: ["x"] }],
    ["an equation", "$y = 2x + 3$", { expression: "3", value: "3" }],
    ["a power", "$2^3$", { expression: "1+2", value: "3" }],
  ])(
    "counts no computation that names only a part of the response (%s)",
    (_name, response_md, check) => {
      const question = parse({
        pairs: [{ premise_md: "Soal", response_md, check }, ...SAMPLE.pairs.slice(1)],
      });
      const claims = matchingType.toVersion(question).verificationClaims as Claim[];
      expect(claims[0]).not.toHaveProperty("expression");
    },
  );

  it.each([
    ["a number with its unit", "$24\\text{ cm}^2$", "24"],
    ["a decimal", "2,5", "2.5"],
    ["an amount", "Rp12.000", "12000"],
  ])("counts a computation that gives the whole response (%s)", (_name, text, value) => {
    const question = parse({
      pairs: [
        {
          premise_md: "Soal",
          response_md: text,
          check: { expression: value, value },
        },
        ...SAMPLE.pairs.slice(1),
      ],
    });
    const claims = matchingType.toVersion(question).verificationClaims as Claim[];
    expect(verifyClaims(claims).results[0].status).toBe("pass");
  });

  it.each([
    "Pernyataan pertama: 2+3=5.",
    "Pernyataan kedua bernilai 9.",
    "Pernyataan ke-2 hasilnya 9.",
    "Soal 1: 2+3=5.",
    "(1) 2+3 = 5; (2) 4+5 = 9.",
    "Untuk 1), jumlahkan.",
    "Pasangan 1 adalah 5.",
  ])("keeps the premises in place for the reference %s", (explanation_md) => {
    const question = parse({ explanation_md });
    const arranged = matchingType.arrangeOptions(question, 3);
    expect(arranged.premises.map((p) => p.text_md)).toEqual(
      question.premises.map((p) => p.text_md),
    );
    expect(matched(arranged)).toEqual(matched(question));
  });

  it("keeps the premises in place when one names another by its number", () => {
    const question = parse({
      pairs: [
        ...SAMPLE.pairs.slice(0, 2),
        { premise_md: "Dua kali hasil pernyataan 1", response_md: "12" },
      ],
    });
    const arranged = matchingType.arrangeOptions(question, 3);
    expect(arranged.premises.map((p) => p.text_md)).toEqual(
      question.premises.map((p) => p.text_md),
    );
  });

  it.each([
    "Jadi $3+3$ → A, lalu yang lain → B.",
    "Sisa yang tidak terpakai: D.",
    "Hasilnya pasangan F.",
  ])("keeps the responses in place for the reference %s", (explanation_md) => {
    const question = parse({ explanation_md });
    const arranged = matchingType.arrangeOptions(question, 3);
    expect(arranged.responses).toEqual(question.responses);
    expect(matched(arranged)).toEqual(matched(question));
  });

  it("still reorders when maths only looks like a reference", () => {
    const question = parse({
      explanation_md: "Kedua bilangan dijumlahkan, misalnya $f(2) = A$.",
    });
    expect(matchingType.arrangeOptions(question, 3).responses).toEqual([
      "2",
      "6",
      "8",
      "10",
    ]);
  });

  const picked = (question: ReturnType<typeof parse>) =>
    question.premises.map((p) => p.response).join("");

  it.each([
    "Kursi pada baris ke-3 lebih banyak.",
    "Titik A (2, 3) dan titik B (4, 5).",
    "Suhunya 30 °C.",
  ])("still shuffles the premises for ordinary wording: %s", (explanation_md) => {
    const question = parse({ explanation_md });
    const arranged = matchingType.arrangeOptions(question, 3);
    expect(picked(arranged)).not.toBe("012");
    expect(matched(arranged)).toEqual(matched(question));
  });

  it("never leaves the key running A, B, C when the premises must stay", () => {
    const question = parse({ explanation_md: "Pernyataan 1 dihitung dahulu." });
    // The pairs are given smallest first, so sorted responses would run A, B, C.
    const sorted = parse({
      explanation_md: question.explanation_md,
      pairs: [pair("a", "1"), pair("b", "2"), pair("c", "3")],
      extras: ["4"],
    });
    const arranged = matchingType.arrangeOptions(sorted, 3);
    expect(arranged.responses).toEqual(["4", "3", "2", "1"]);
    expect(matched(arranged)).toEqual(matched(sorted));
  });

  it.each([
    "Jadi $2+3 \\to \\text{A}$.",
    "Yang tersisa $\\text{F}$.",
    "Yang tersisa $F$.",
  ])("keeps the responses in place for a letter inside maths: %s", (explanation_md) => {
    const question = parse({ explanation_md });
    expect(matchingType.arrangeOptions(question, 3).responses).toEqual(
      question.responses,
    );
  });

  it.each(["Kalimat 2 salah.", "Pertanyaan 2 mudah.", "Lihat no 2.", "Pernyataan $2$."])(
    "keeps the premises in place for the reference %s",
    (explanation_md) => {
      const question = parse({ explanation_md });
      const arranged = matchingType.arrangeOptions(question, 3);
      expect(arranged.premises.map((p) => p.text_md)).toEqual(
        question.premises.map((p) => p.text_md),
      );
    },
  );

  it.each([
    ["$2{,}5$", "2.5"],
    ["$12{,}5\\text{ cm}$", "12.5"],
  ])("counts a computation for the LaTeX decimal %s", (response_md, value) => {
    const question = parse({
      pairs: [
        { premise_md: "Soal", response_md, check: { expression: value, value } },
        ...SAMPLE.pairs.slice(1),
      ],
    });
    const claims = matchingType.toVersion(question).verificationClaims as Claim[];
    expect(verifyClaims(claims).results[0].status).toBe("pass");
  });

  it("gives each pair an equal share of the points (D-053)", () => {
    const body = matchingType.fromVersion(matchingType.toVersion(parse()));
    expect(matchingType.keyParts(body, 6)).toEqual([
      { answerMd: "(1) A", points: 2 },
      { answerMd: "(2) B", points: 2 },
      { answerMd: "(3) C", points: 2 },
    ]);
  });

  it("searches the premises and the responses", () => {
    expect(matchingType.searchText(matchingType.toVersion(parse()))).toEqual([
      "Jodohkan setiap operasi dengan hasilnya.",
      "$3 + 3$",
      "$2 \\times 5$",
      "$9 - 7$",
      "6",
      "10",
      "2",
      "8",
      "Hitung satu per satu.",
    ]);
  });

  it("puts numeric responses in order and keeps every pair", () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const question = parse();
      const arranged = matchingType.arrangeOptions(question, seed);
      expect(arranged.responses).toEqual(["2", "6", "8", "10"]);
      expect(matched(arranged)).toEqual(matched(question));
      // The key never runs A, B, C down the page.
      const picked = arranged.premises.map((p) => p.response);
      expect(picked).not.toEqual([...picked].sort((a, b) => a - b));
    }
  });

  it("shuffles responses that are not numbers", () => {
    const words = parse({
      pairs: [pair("p1", "kubus"), pair("p2", "balok"), pair("p3", "prisma")],
      extras: ["limas"],
    });
    const orders = new Set(
      [1, 2, 3, 4, 5, 6].map((seed) =>
        matchingType.arrangeOptions(words, seed).responses.join(),
      ),
    );
    expect(orders.size).toBeGreaterThan(1);
    expect(matched(matchingType.arrangeOptions(words, 9))).toEqual(matched(words));
  });

  it("keeps the order when a text names a letter or a number of the lists", () => {
    const named = parse({ explanation_md: "Pernyataan 2 cocok dengan pilihan B." });
    expect(matchingType.arrangeOptions(named, 3)).toEqual(named);
  });
});
