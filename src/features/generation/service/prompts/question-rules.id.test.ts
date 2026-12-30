import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_SET_SIZE, MIN_SET_SIZE } from "@/lib/question-types";
import type { BuiltQuestionType } from "@/features/question-types";
import { estimateTokens } from "../material-context";
import { batchCapacity } from "../plan-batches";
import { batchReservation, GENERATE_QUOTA, PROMPT_RESERVE_TOKENS } from "../quota";
import { withStimulusSetRules } from "./blocks/stimulus-set";
import { buildGenerateComplexChoicePrompt } from "./blocks/complex-choice";
import { buildGenerateEssayPrompt } from "./blocks/essay";
import { buildGenerateMatchingPrompt } from "./blocks/matching";
import { buildGenerateShortAnswerPrompt } from "./blocks/short-answer";
import { buildGenerateTwoTierPrompt } from "./blocks/two-tier";
import {
  buildGenerateMcPrompt,
  materialContextBudget,
  QUESTION_RULES,
} from "./generate-mc.id";
import { buildRegeneratePrompt } from "./regenerate-mc.id";

const params = {
  grade: 8 as const,
  topicTitle: "Topik contoh",
  topicScopeNotes: "Cakupan contoh",
  difficulty: "sedang" as const,
  count: 2,
  dataClass: "C0" as const,
};

const BUILDERS = {
  multiple_choice: buildGenerateMcPrompt,
  short_answer: buildGenerateShortAnswerPrompt,
  complex_choice: buildGenerateComplexChoicePrompt,
  essay: buildGenerateEssayPrompt,
  matching: buildGenerateMatchingPrompt,
  two_tier: buildGenerateTwoTierPrompt,
};
const TYPES = Object.keys(BUILDERS) as BuiltQuestionType[];

interface CatalogueTopic {
  title: string;
  scopeNotes: string;
  objectives: { code: string; text: string }[];
}
const catalogue = (
  JSON.parse(readFileSync("data/curriculum/fase-d-v2.json", "utf8")) as {
    topics: CatalogueTopic[];
  }
).topics;
const length = (topic: CatalogueTopic) => JSON.stringify(topic).length;
const longest = catalogue.reduce((a, b) => (length(b) > length(a) ? b : a));

// What a call may send and reserve at most: a repair note, and in material mode as many
// passages as the budget allows, under ten headers.
function largestCall(type: BuiltQuestionType, count: number, stimulusSet: boolean) {
  const budget = materialContextBudget(count, type, false, stimulusSet);
  const passages = Array.from({ length: 10 }, (_, i) => ({
    id: `P${String(i + 100)}`,
    text: "a".repeat(Math.floor(budget / 10) * 3.5),
  }));
  const built = BUILDERS[type]({
    grade: 8,
    topicTitle: longest.title,
    topicScopeNotes: longest.scopeNotes,
    objectives: longest.objectives,
    difficulty: "sedang",
    count,
    levels: Array.from({ length: count }, () => "hots" as const),
    dataClass: "C2",
    stimulusSet,
    correctionNote: "x".repeat(300),
    passages,
  });
  const { system, prompt } = stimulusSet ? withStimulusSetRules(built, false) : built;
  return estimateTokens(system + prompt) + batchReservation({ type, count, stimulusSet });
}

describe("a call with material fits one minute of the model's budget", () => {
  it.each(TYPES)("for a full %s batch", (type) => {
    const count = batchCapacity(type, GENERATE_QUOTA.perMinute);
    expect(largestCall(type, count, false)).toBeLessThanOrEqual(GENERATE_QUOTA.perMinute);
  });

  it.each(TYPES)("for a %s stimulus set of every size", (type) => {
    for (let count = MIN_SET_SIZE; count <= MAX_SET_SIZE[type]; count += 1) {
      expect(largestCall(type, count, true), String(count)).toBeLessThanOrEqual(
        GENERATE_QUOTA.perMinute,
      );
      expect(
        materialContextBudget(count, type, false, true),
        String(count),
      ).toBeGreaterThanOrEqual(400);
    }
  });
});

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

  it("asks for degrees, the textbook's words and the value of pi the question states", () => {
    const { prompt } = buildGenerateMcPrompt(params);
    expect(prompt).toContain("bukan radian");
    expect(prompt).toContain("juring");
    expect(prompt).toContain("3.14 atau 22/7");
  });

  it("asks for given units, believable sizes, the same letters and methods in scope", () => {
    expect(QUESTION_RULES).toContain("skala");
    expect(QUESTION_RULES).toContain("masuk akal");
    expect(QUESTION_RULES).toContain("huruf");
    expect(QUESTION_RULES).toContain("trigonometri");
    expect(QUESTION_RULES).toContain("persamaan kuadrat");
    // Pythagoras needs a square root of both sides.
    expect(QUESTION_RULES).toContain("x² = bilangan");
  });
});
