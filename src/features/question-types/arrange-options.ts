// The order the options are saved in (D-052): numbers (and surds) in one unit go smallest first, as a teacher
// would write them; anything else is shuffled.
import { seededShuffle } from "@/lib/seeded-shuffle";
import { responseLabel, statementLabel } from "@/lib/question-types";
import type { ComplexChoiceQuestion } from "./complex-choice-schema";
import type { MatchingQuestion } from "./matching-schema";
import type { MultipleChoiceQuestion } from "./mc-schema";
import { prose, reorderOptions } from "./mc-shuffle";
import { parseQuantity, parseSurd } from "./quantity";

// "≈ 9,43 cm", "$\\approx 9{,}43$", "sekitar 9,43 cm": placed by the number it rounds to.
const APPROXIMATELY = /(?:≈|\\approx\b|^\s*(?:kira-kira|sekitar|kurang lebih)\s+)\s*/giu;

const numbersFirst =
  (seed: number) =>
  <T extends { option: { text_md: string } }>(movable: T[]): T[] => {
    const parsed = movable.flatMap((item) => {
      // Surds and rounded values are read here only, to place them among numbers
      // ("5, √61, ≈ 9,43, 13"): they never decide that two answers are equal.
      const text = item.option.text_md.replace(APPROXIMATELY, "");
      const quantity = parseQuantity(text) ?? parseSurd(text);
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

// "Pernyataan 2", "soal kedua", "(1)", "untuk 2)": the premises stay where a text counts on
// their numbers or places.
const NAMES_A_NUMBER =
  /\b(?:pernyataan|premis|nomor|no\.?|soal|pertanyaan|kalimat|pasangan|butir|poin)\s*(?:yang\s+)?(?:ke\s*-?\s*)?(?:\(?\d|(?:pertama|kedua|ketiga|keempat|kelima|keenam|terakhir)\b)|(?<![\p{L}\p{N}_])\([1-6]\)|(?:^|[;:.]\s+|untuk\s+)[1-6]\)/iu;
// A lone capital A to H in the working names a response: "→ F". "A(1, 2)" and "A = 10" do not.
const NAMES_A_LETTER = /(?<![\p{L}\p{N}_'°])[A-H](?![\p{L}\p{N}_'(]|\s*=)/u;
// The same letter written as maths: "$F$", "\text{A}".
const LETTER_IN_MATHS =
  /\$\s*[A-H]\s*\$|\\(?:text|mathrm|mathbf|textbf|mathit)\s*\{\s*[A-H]\s*\}/u;

const namesALetter = (text: string) =>
  LETTER_IN_MATHS.test(text) || NAMES_A_LETTER.test(prose(text));
// "$2$" is the number 2 to a reader.
const namesANumber = (text: string) =>
  NAMES_A_NUMBER.test(prose(text.replace(/\$\s*(\d)\s*\$/g, "$1")));

/**
 * The responses of a menjodohkan in the same order rule, then the premises shuffled, so the key
 * does not run A, B, C down the page. A text that names a letter keeps the responses as written,
 * one that names a number keeps the premises; the responses then run the other way if the key
 * would read A, B, C.
 */
export function arrangePairs<Q extends MatchingQuestion>(question: Q, seed: number): Q {
  const options = question.responses.map((text_md, from) => ({
    label: responseLabel(from),
    text_md,
    from,
  }));
  const working = [question.explanation_md, ...question.steps];
  const lettered = working.some(namesALetter);
  const arranged = lettered
    ? { options }
    : reorderOptions(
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
    ...working,
    ...question.responses,
    ...question.premises.map((premise) => premise.text_md),
  ];
  const diagonal = (list: typeof premises) =>
    list.every((premise, i) => i === 0 || list[i - 1].response < premise.response);
  if (texts.some(namesANumber)) {
    if (lettered || !diagonal(premises)) return { ...question, responses, premises };
    return {
      ...question,
      responses: [...responses].reverse(),
      premises: premises.map((premise) => ({
        ...premise,
        response: responses.length - 1 - premise.response,
      })),
    };
  }
  const shuffled = seededShuffle(premises, seed + 1);
  return {
    ...question,
    responses,
    premises: diagonal(shuffled)
      ? [...shuffled.slice(1), ...shuffled.slice(0, 1)]
      : shuffled,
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
