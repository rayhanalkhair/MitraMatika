import { describe, expect, it } from "vitest";
import { commaDecimals } from "./comma-decimals";

const stem = (text: string) =>
  (commaDecimals({ stem_md: text }) as { stem_md: string }).stem_md;

describe("decimals in displayed text", () => {
  it.each<[string, string]>([
    ["$0.5\\pi$ dan $0.25 \\times 4$", "$0,5\\pi$ dan $0,25 \\times 4$"],
    ["Panjang 2.5 cm.", "Panjang 2,5 cm."],
    ["3.14159", "3,14159"],
    ["-7.5", "-7,5"],
    ["1.000 orang", "1.000 orang"],
    ["12.345,5 dan 1.234.567", "12.345,5 dan 1.234.567"],
    ["Pukul 07.30 pagi", "Pukul 07.30 pagi"],
    ["jam 7.15", "jam 7.15"],
    ["$a\\hspace{0.5em}b$", "$a\\hspace{0.5em}b$"],
    ["versi 1.2.3", "versi 1.2.3"],
    ["Ada 5. Lalu 6.", "Ada 5. Lalu 6."],
  ])("writes %s as %s", (from, to) => {
    expect(stem(from)).toBe(to);
  });

  it("changes displayed fields only", () => {
    const answer = {
      questions: [
        {
          stem_md: "1.5",
          options: [{ label: "A", text_md: "1.5", mistake_md: "1.5" }],
          answer: { display_md: "1.5", machine: "1.5", unit: "cm" },
          accepted: ["1.5"],
          explanation_md: "1.5",
          steps: ["1.5"],
          key_points: ["1.5"],
          verification_claims: [
            { type: "numeric_eval", expression: "1.5", expected: "1.5" },
          ],
          figure: { kind: "triangle", label: "1.5" },
        },
      ],
      stimulus: { body_md: "1.5" },
    };
    expect(commaDecimals(answer)).toEqual({
      questions: [
        {
          stem_md: "1,5",
          options: [{ label: "A", text_md: "1,5", mistake_md: "1,5" }],
          answer: { display_md: "1,5", machine: "1.5", unit: "cm" },
          accepted: ["1.5"],
          explanation_md: "1,5",
          steps: ["1,5"],
          key_points: ["1,5"],
          verification_claims: [
            { type: "numeric_eval", expression: "1.5", expected: "1.5" },
          ],
          figure: { kind: "triangle", label: "1.5" },
        },
      ],
      stimulus: { body_md: "1,5" },
    });
  });
});
