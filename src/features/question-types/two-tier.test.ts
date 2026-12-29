import { describe, expect, it } from "vitest";
import { twoTierQuestionSchema } from "./two-tier-schema";
import { twoTierType } from "./two-tier";

const options = (texts: string[], key: number) =>
  texts.map((text_md, i) => ({
    label: "ABCD"[i],
    text_md,
    ...(i === key ? {} : { mistake_md: `Salah paham ${text_md}` }),
  }));

const AI = {
  stem_md: "Segitiga siku-siku bersisi 6 cm dan 8 cm. Berapa sisi miringnya?",
  options: options(["14 cm", "10 cm", "12 cm", "48 cm"], 1),
  correctLabel: "B",
  reason: {
    options: options(
      [
        "Sisi miring adalah jumlah kedua sisi.",
        "Kuadrat sisi miring sama dengan jumlah kuadrat kedua sisi.",
        "Sisi miring adalah dua kali sisi terpendek.",
        "Sisi miring adalah hasil kali kedua sisi.",
      ],
      1,
    ),
    correctLabel: "B",
  },
  answer: { display_md: "10 cm", machine: "10" },
  explanation_md: "Pythagoras.",
  steps: ["Kuadratkan.", "Akarkan."],
  verification_claims: [
    { type: "numeric_eval", expression: "sqrt(6^2+8^2)", expected: "10" },
  ],
  metadata: { difficulty: "sedang" },
};

const parse = (patch: Record<string, unknown> = {}) =>
  twoTierQuestionSchema.parse({ ...AI, ...patch });
const check = (patch: Record<string, unknown>) =>
  twoTierType.structuralChecks(parse(patch)).map((finding) => finding.code);

describe("pilihan ganda beralasan", () => {
  it("stores the answer tier as a pilihan ganda and the reason beside it", () => {
    const version = twoTierType.toVersion(parse());
    expect(version.options).toHaveLength(4);
    expect(version.answer).toMatchObject({ correctLabel: "B", machine: "10" });
    const body = twoTierType.fromVersion(version);
    expect(body).toMatchObject({ correctLabel: "B", reason: { correctLabel: "B" } });
    expect(body.reason?.options).toHaveLength(4);
    // No note on either key.
    expect(body.reason?.options[1]).not.toHaveProperty("mistakeMd");
    expect(body.options?.[1]).not.toHaveProperty("mistakeMd");
  });

  it("splits the points evenly over the two tiers (D-053)", () => {
    const body = twoTierType.fromVersion(twoTierType.toVersion(parse()));
    expect(twoTierType.keyParts(body, 5)).toEqual([
      { answerMd: "B", points: 2.5 },
      { answerMd: "B", points: 2.5 },
    ]);
  });

  it("holds the reason tier to the rules of the options", () => {
    expect(check({})).toEqual([]);
    const same = options(["Satu.", "Satu.", "Tiga.", "Empat."], 0);
    expect(check({ reason: { options: same, correctLabel: "A" } })).toContain(
      "options_not_distinct",
    );
    const bare = AI.reason.options.map(({ label, text_md }) => ({ label, text_md }));
    expect(check({ reason: { options: bare, correctLabel: "B" } })).toContain(
      "mistake_note_missing",
    );
    const long = options(["x".repeat(301), "Dua.", "Tiga.", "Empat."], 0);
    expect(check({ reason: { options: long, correctLabel: "A" } })).toContain(
      "length_out_of_bounds",
    );
  });

  it("orders each tier on its own and keeps both keys on their text", () => {
    const arranged = twoTierType.arrangeOptions(parse(), 7);
    // Numbers in one unit go smallest first.
    expect(arranged.options.map((o) => o.text_md)).toEqual([
      "10 cm",
      "12 cm",
      "14 cm",
      "48 cm",
    ]);
    expect(arranged.correctLabel).toBe("A");
    const key = arranged.reason.options.find(
      (o) => o.label === arranged.reason.correctLabel,
    );
    expect(key?.text_md).toBe(AI.reason.options[1].text_md);
    expect(arranged.steps).toEqual(AI.steps);
    expect(arranged.reason.options).toHaveLength(4);
  });

  it("leaves a tier as written when the other names one of its letters", () => {
    const naming = options(
      ["Karena pilihan B dikuadratkan.", "Dua.", "Tiga.", "Empat."],
      0,
    );
    const arranged = twoTierType.arrangeOptions(
      parse({ reason: { options: naming, correctLabel: "A" } }),
      7,
    );
    expect(arranged.options.map((o) => o.text_md)).toEqual(
      AI.options.map((o) => o.text_md),
    );
  });

  it("searches both tiers", () => {
    const text = twoTierType.searchText(twoTierType.toVersion(parse()));
    expect(text).toContain("14 cm");
    expect(text).toContain(AI.reason.options[0].text_md);
  });
});

describe("two-tier order and reason letters", () => {
  it.each([
    "Alasan B benar karena memakai Pythagoras.",
    "Jadi alasan (b) yang tepat.",
    "Alasan kedua menjelaskan jawaban.",
    "Alasan $B$ benar karena memakai Pythagoras.",
    "Alasan $\\text{B}$ benar.",
    "Alasan **B** benar karena memakai Pythagoras.",
    "Alasannya adalah B.",
    "Alasan yang benar adalah B.",
  ])("keeps the reasons as written when the working says: %s", (explanation_md) => {
    const arranged = twoTierType.arrangeOptions(parse({ explanation_md }), 7);
    expect(arranged.reason.options.map((o) => o.text_md)).toEqual(
      AI.reason.options.map((o) => o.text_md),
    );
    expect(arranged.reason.correctLabel).toBe("B");
  });
});

describe("two-tier reasons that name each other", () => {
  it("keeps them as written", () => {
    const naming = AI.reason.options.map((option, i) =>
      i === 0 ? { ...option, mistake_md: "Mirip alasan C, hanya terbalik." } : option,
    );
    const arranged = twoTierType.arrangeOptions(
      parse({ reason: { options: naming, correctLabel: "B" } }),
      7,
    );
    expect(arranged.reason.options.map((o) => o.text_md)).toEqual(
      AI.reason.options.map((o) => o.text_md),
    );
  });
});
