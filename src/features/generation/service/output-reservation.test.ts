import { describe, expect, it } from "vitest";
import { questionTypes, type BuiltQuestionType } from "@/features/question-types";
import { batchCapacity } from "./plan-batches";
import { materialContextBudget } from "./prompts/generate-mc.id";
import {
  GENERATE_QUOTA,
  MATERIAL_FLOOR_TOKENS,
  outputReservation,
  PROMPT_RESERVE_TOKENS,
} from "./quota";

// What one question of each type may write before the answer is cut off: the gateway caps the
// provider at three times the reservation.
const EXPECTED: Record<BuiltQuestionType, number> = {
  multiple_choice: 700,
  short_answer: 700,
  complex_choice: 900,
  essay: 1_400,
  matching: 1_200,
  two_tier: 1_100,
};

const TYPES = Object.keys(questionTypes) as BuiltQuestionType[];

describe("output token reservation", () => {
  it.each(TYPES)("reserves %s's own output per question", (type) => {
    expect(questionTypes[type].outputTokensPerQuestion).toBe(EXPECTED[type]);
    expect(outputReservation(type, 3)).toBe(3 * EXPECTED[type]);
  });

  it.each(TYPES)(
    "leaves a full %s batch room for the prompt and material inside one minute",
    (type) => {
      const count = batchCapacity(type, GENERATE_QUOTA.perMinute);
      expect(
        outputReservation(type, count) + PROMPT_RESERVE_TOKENS + MATERIAL_FLOOR_TOKENS,
      ).toBeLessThanOrEqual(GENERATE_QUOTA.perMinute);
      expect(materialContextBudget(count, type)).toBeGreaterThanOrEqual(
        MATERIAL_FLOOR_TOKENS,
      );
    },
  );

  it("keeps the batch sizes of the types as they were", () => {
    expect(TYPES.map((type) => batchCapacity(type, GENERATE_QUOTA.perMinute))).toEqual(
      TYPES.map((type) =>
        Math.min(
          5,
          Math.floor(GENERATE_QUOTA.perMinute / questionTypes[type].tokensPerQuestion),
        ),
      ),
    );
  });
});
