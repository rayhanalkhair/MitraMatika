import { describe, expect, it } from "vitest";
import { checkMultipleChoice } from "@/features/question-types/mc-checks";
import { commaDecimals } from "./comma-decimals";

const stem = (text: string) =>
  (commaDecimals({ stem_md: text }) as { stem_md: string }).stem_md;

describe("decimals in displayed formulas", () => {
  it.each<[string, string]>([
    ["$0.5\\pi$ dan $0.25 \\times 4$", "$0{,}5\\pi$ dan $0{,}25 \\times 4$"],
    ["$x = -7.5$", "$x = -7{,}5$"],
    ["$$3.14159$$", "$$3{,}14159$$"],
    ["$(1.5)^2$", "$(1{,}5)^2$"],
    ["$12{,}5 + 1.25$", "$12{,}5 + 1{,}25$"],
    ["$2.5\\text{ cm}$", "$2{,}5\\text{ cm}$"],
  ])("writes %s as %s", (from, to) => {
    expect(stem(from)).toBe(to);
  });

  it.each([
    // A point, a set, a list or an interval: a comma would change what it says.
    "$(1.5,2.5)$",
    "$(1.5, 2)$",
    "$\\{1.5, 2.5\\}$",
    "$[0.5; 1.5]$",
    // A LaTeX length is no number to read.
    "$a\\hspace{0.5cm}b$",
    "$a\\hspace{0.5 cm}b$",
    "$\\rule{0.4pt}{2.5em}$",
    "$a\\\\[0.5em] b$",
    // Text outside formulas is left as the model wrote it.
    "Panjang 2.5 cm.",
    "Pukul 07.00 sampai 09.30.",
    "Rapat mulai 07.30 WIB.",
    "Lihat Gambar 2.1.",
    "Buka contoh.id/v1.2 untuk berlatih.",
    "1.000 orang",
    // Thousands, a longer dotted number, or a number after a letter.
    "$1.000$",
    "$v1.2$",
    "$1.2.3$",
  ])("leaves %s", (text) => {
    expect(stem(text)).toBe(text);
  });

  it("changes displayed fields only", () => {
    const answer = {
      questions: [
        {
          stem_md: "$1.5$",
          options: [{ label: "A", text_md: "$1.5$", mistake_md: "$1.5$" }],
          answer: { display_md: "$1.5$", machine: "1.5", unit: "cm" },
          accepted: ["$1.5$"],
          steps: ["$1.5$"],
          key_points: ["$1.5$"],
          verification_claims: [{ expression: "$1.5$" }],
          figure: { label: "$1.5$" },
        },
      ],
      stimulus: { body_md: "$1.5$" },
    };
    expect(commaDecimals(answer)).toEqual({
      questions: [
        {
          stem_md: "$1{,}5$",
          options: [{ label: "A", text_md: "$1{,}5$", mistake_md: "$1{,}5$" }],
          answer: { display_md: "$1{,}5$", machine: "1.5", unit: "cm" },
          accepted: ["$1.5$"],
          steps: ["$1{,}5$"],
          key_points: ["$1{,}5$"],
          verification_claims: [{ expression: "$1.5$" }],
          figure: { label: "$1.5$" },
        },
      ],
      stimulus: { body_md: "$1{,}5$" },
    });
  });

  it("keeps a changed option matching its machine value", () => {
    const question = (machine: string) => ({
      stem_md: "Berapa?",
      options: ["$1{,}5$", "$2{,}5$", "3", "4"].map((text_md, i) => ({
        label: "ABCD"[i] as "A",
        text_md,
      })),
      correctLabel: "A" as const,
      answer: { display_md: "$1{,}5$", machine },
      explanation_md: "x",
      steps: ["a", "b"],
      verification_claims: [],
      metadata: { difficulty: "mudah" as const },
    });
    expect(checkMultipleChoice(question("1.5"))).toEqual([]);
    // Another option holds the answer: still found through the braces.
    expect(checkMultipleChoice(question("2.5"))).not.toEqual([]);
  });
});
