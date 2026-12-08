import { COGNITIVE_LEVELS, type CognitiveLevel } from "@/lib/question-types";
import type { LevelMix } from "../schema/quality";

/**
 * The target level of each of `total` questions, from the request's percentages by largest
 * remainder (ties go to the lower level). Deterministic, so a resumed job gets the same slots.
 */
export function levelSlots(mix: LevelMix, total: number): CognitiveLevel[] {
  // In hundredths of a question: whole integers, so no floating point rounding.
  const shares = COGNITIVE_LEVELS.map((level) => ({
    level,
    count: Math.floor((mix[level] * total) / 100),
    remainder: (mix[level] * total) % 100,
  }));
  const left = total - shares.reduce((sum, share) => sum + share.count, 0);
  for (const share of [...shares]
    .sort((a, b) => b.remainder - a.remainder)
    .slice(0, left)) {
    share.count += 1;
  }
  return shares.flatMap(({ level, count }) => Array<CognitiveLevel>(count).fill(level));
}
