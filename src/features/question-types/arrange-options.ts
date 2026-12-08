// The order the options are saved in (D-052): numbers in one unit go smallest first, as a teacher
// would write them; anything else is shuffled.
import { seededShuffle } from "@/lib/seeded-shuffle";
import type { MultipleChoiceQuestion } from "./mc-schema";
import { reorderOptions } from "./mc-shuffle";
import { parseQuantity } from "./quantity";

export function arrangeOptions<Q extends MultipleChoiceQuestion>(
  question: Q,
  seed: number,
): Q {
  return reorderOptions(question, (movable) => {
    const parsed = movable.flatMap((item) => {
      const quantity = parseQuantity(item.option.text_md);
      return quantity ? [{ item, ...quantity }] : [];
    });
    const numeric =
      parsed.length === movable.length &&
      parsed.every(({ unit }) => unit === parsed[0].unit);
    return numeric
      ? parsed.sort((a, b) => a.value - b.value).map(({ item }) => item)
      : seededShuffle(movable, seed);
  });
}
