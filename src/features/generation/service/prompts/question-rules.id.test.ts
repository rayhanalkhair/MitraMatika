import { describe, expect, it } from "vitest";
import { estimateTokens } from "../material-context";
import { batchCapacity } from "../plan-batches";
import { GENERATE_QUOTA, PROMPT_RESERVE_TOKENS } from "../quota";
import { buildGenerateComplexChoicePrompt } from "./blocks/complex-choice";
import { buildGenerateEssayPrompt } from "./blocks/essay";
import { buildGenerateMatchingPrompt } from "./blocks/matching";
import { buildGenerateShortAnswerPrompt } from "./blocks/short-answer";
import { buildGenerateTwoTierPrompt } from "./blocks/two-tier";
import { buildGenerateMcPrompt, QUESTION_RULES } from "./generate-mc.id";
import { buildRegeneratePrompt } from "./regenerate-mc.id";

const params = {
  grade: 8 as const,
  topicTitle: "Topik contoh",
  topicScopeNotes: "Cakupan contoh",
  difficulty: "sedang" as const,
  count: 2,
  dataClass: "C0" as const,
};

describe("rules every question follows", () => {
  it.each([
    ["multiple choice", buildGenerateMcPrompt],
    ["short answer", buildGenerateShortAnswerPrompt],
    ["complex choice", buildGenerateComplexChoicePrompt],
    ["essay", buildGenerateEssayPrompt],
    ["matching", buildGenerateMatchingPrompt],
    ["two tier", buildGenerateTwoTierPrompt],
  ])("are in the %s prompt, also when a question is written again", (_type, build) => {
    expect(build(params).prompt).toContain(QUESTION_RULES);
    const again = buildRegeneratePrompt(build, {
      pack: params,
      previousStemMd: "Soal lama",
      hint: null,
    });
    expect(again.prompt).toContain(QUESTION_RULES);
  });

  // A topic as long as the longest of the catalogue, with every optional block but figures.
  it.each([
    buildGenerateMcPrompt,
    buildGenerateShortAnswerPrompt,
    buildGenerateComplexChoicePrompt,
    buildGenerateEssayPrompt,
    buildGenerateMatchingPrompt,
    buildGenerateTwoTierPrompt,
  ])("fits the tokens reserved for a prompt", (build) => {
    const { system, prompt } = build({
      ...params,
      topicScopeNotes: "x".repeat(171),
      objectives: [1, 2, 3, 4].map((n) => ({
        code: `TP-${String(n)}`,
        text: "y".repeat(100),
      })),
      count: 5,
      levels: ["lots", "mots", "mots", "hots", "hots"],
      pictures: true,
    });
    expect(estimateTokens(system + prompt)).toBeLessThanOrEqual(PROMPT_RESERVE_TOKENS);
  });

  it("leaves the batch sizes with figures as they were", () => {
    const types = [
      "multiple_choice",
      "short_answer",
      "complex_choice",
      "essay",
      "matching",
      "two_tier",
    ] as const;
    expect(
      types.map((type) => batchCapacity(type, GENERATE_QUOTA.perMinute, true)),
    ).toEqual([5, 5, 4, 2, 3, 3]);
  });

  it("asks for given units, believable sizes, the same letters and methods in scope", () => {
    expect(QUESTION_RULES).toContain("skala");
    expect(QUESTION_RULES).toContain("masuk akal");
    expect(QUESTION_RULES).toContain("huruf");
    expect(QUESTION_RULES).toContain("trigonometri");
    expect(QUESTION_RULES).toContain("persamaan kuadrat");
  });
});
