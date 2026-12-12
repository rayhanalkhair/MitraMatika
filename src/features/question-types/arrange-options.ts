// The order the options are saved in (D-052): numbers in one unit go smallest first, as a teacher
// would write them; anything else is shuffled.
import { seededShuffle } from "@/lib/seeded-shuffle";
import { statementLabel } from "@/lib/question-types";
import type { ComplexChoiceQuestion } from "./complex-choice-schema";
import type { MultipleChoiceQuestion } from "./mc-schema";
import { reorderOptions } from "./mc-shuffle";
import { parseQuantity } from "./quantity";

const numbersFirst =
  (seed: number) =>
  <T extends { option: { text_md: string } }>(movable: T[]): T[] => {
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
  };

export function arrangeOptions<Q extends MultipleChoiceQuestion>(
  question: Q,
  seed: number,
): Q {
  return reorderOptions(question, numbersFirst(seed));
}

/**
 * The options of a multi_select in the same order rule; each keeps its own key and note. The
 * statements of the other variants are read one by one, so they stay as written.
 */
export function arrangeStatements<Q extends ComplexChoiceQuestion>(
  question: Q,
  seed: number,
): Q {
  if (question.variant !== "multi_select") return question;
  const options = question.statements.map((statement, from) => ({
    label: statementLabel("multi_select", from),
    text_md: statement.text_md,
    mistake_md: statement.mistake_md,
    from,
  }));
  const arranged = reorderOptions(
    {
      options,
      correctLabel: options.find((_, i) => question.statements[i].correct)?.label,
      stem_md: question.stem_md,
      explanation_md: question.explanation_md,
      steps: question.steps,
    },
    numbersFirst(seed),
  );
  return {
    ...question,
    statements: arranged.options.map(({ from }) => question.statements[from]),
  };
}
