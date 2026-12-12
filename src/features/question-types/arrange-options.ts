// The order the options are saved in (D-052): numbers in one unit go smallest first, as a teacher
// would write them; anything else is shuffled.
import { seededShuffle } from "@/lib/seeded-shuffle";
import { responseLabel, statementLabel } from "@/lib/question-types";
import type { ComplexChoiceQuestion } from "./complex-choice-schema";
import type { MatchingQuestion } from "./matching-schema";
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

// "Pernyataan 2", "nomor (3)": the premises stay where a text counts on their numbers.
const NAMES_A_NUMBER = /\b(?:pernyataan|premis|nomor|no\.)\s*\(?\d/iu;

/**
 * The responses of a menjodohkan in the same order rule, then the premises shuffled, so the key
 * does not run A, B, C down the page. A text that names a letter or a number keeps that list as
 * written.
 */
export function arrangePairs<Q extends MatchingQuestion>(question: Q, seed: number): Q {
  const options = question.responses.map((text_md, from) => ({
    label: responseLabel(from),
    text_md,
    from,
  }));
  const arranged = reorderOptions(
    {
      options,
      correctLabel: "A",
      stem_md: question.stem_md,
      explanation_md: question.explanation_md,
      steps: question.steps,
    },
    numbersFirst(seed),
  );
  const order = arranged.options.map(({ from }) => from);
  const responses = order.map((from) => question.responses[from]);
  const premises = question.premises.map((premise) => ({
    ...premise,
    response: order.indexOf(premise.response),
  }));
  const texts = [
    question.stem_md,
    question.explanation_md,
    ...question.steps,
    ...question.responses,
  ];
  if (texts.some((text) => NAMES_A_NUMBER.test(text))) {
    return { ...question, responses, premises };
  }
  const shuffled = seededShuffle(premises, seed + 1);
  const diagonal = shuffled.every(
    (premise, i) => i === 0 || shuffled[i - 1].response < premise.response,
  );
  return {
    ...question,
    responses,
    premises: diagonal ? [...shuffled.slice(1), ...shuffled.slice(0, 1)] : shuffled,
  };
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
