import {
  batchJson,
  complexBatchJson,
  complexQuestionJson,
  essayBatchJson,
  essayQuestionJson,
  matchingBatchJson,
  matchingQuestionJson,
  twoTierBatchJson,
  twoTierQuestionJson,
  questionJson,
  shortBatchJson,
  shortQuestionJson,
  solverJson,
} from "@/features/generation";
import { AiProviderError } from "../types";
import type { E2eMaterialTask, Scenario } from "./control";
import {
  crossCheckAnswer,
  extractAnswer,
  ocrAnswer,
  solutionAnswer,
  structureAnswer,
  withCitations,
} from "./material-scripts";

// The kinds of model call the generation pipeline makes (told apart in scripted-provider.ts):
// the batch (and its repair retry), the solver, and the one-question regeneration of a
// contradicted draft; then the calls of the materials and the problem solver.
export type E2eTask = "generate" | "regenerate" | "solver" | E2eMaterialTask;

// What the scripted provider read from the request. `count` is the number of questions the
// generate prompt asked for; `n` identifies the question being solved (see questionJson); `label`
// is the letter of the option holding that question's answer in the solver prompt (the saved
// options are shuffled, so it is not always B).
export interface AnswerContext {
  count?: number;
  // The generate prompt asked for one stimulus with its questions.
  set?: boolean;
  // The generate prompt asked for isian singkat (or hitungan), not multiple choice.
  shortAnswer?: boolean;
  // The generate prompt asked for PG kompleks, uraian, menjodohkan or pilihan ganda beralasan.
  complex?: boolean;
  essay?: boolean;
  twoTier?: boolean;
  matching?: boolean;
  // The solver of a menjodohkan: the letter of each premise.
  pairs?: string[];
  // The solver of a two-tier question: the letter of its right reason.
  reasonLabel?: "A" | "B" | "C" | "D";
  // The solver of a PG kompleks: which of the statements are right.
  truths?: boolean[];
  n?: number;
  label?: "A" | "B" | "C" | "D";
  // Material mode: the passage ids the generate prompt allows ("Gunakan HANYA id berikut").
  passageIds?: string[];
  // The solver: the two numbers of the problem's `a + b`.
  addends?: [number, number];
  // The structure proposal: the material's page count and the key of the SPLDV topic, if listed.
  pageCount?: number;
  topicKey?: string | null;
}

export const E2E_RATE_LIMIT_MESSAGE = "Layanan AI sedang membatasi permintaan.";

// questionJson(n) with a claim that cannot hold: the version is contradicted whatever the solver
// says, and the regeneration is scripted to be just as wrong.
function contradicted(n: number, context: AnswerContext = {}) {
  const { shortAnswer, complex, essay, twoTier } = context;
  if (complex) {
    // A computation that disagrees with the key of the first statement.
    const question = complexQuestionJson(n);
    const [first, ...rest] = question.statements;
    return {
      ...question,
      statements: [{ ...first, check: { expression: "1+1", value: "99" } }, ...rest],
    };
  }
  if (context.matching) {
    // A computation that disagrees with the response of the first pair.
    const question = matchingQuestionJson(n);
    const [first, ...rest] = question.pairs;
    const check = { expression: "1+1", value: first.response_md };
    return { ...question, pairs: [{ ...first, check }, ...rest] };
  }
  const base = essay
    ? essayQuestionJson(n)
    : twoTier
      ? twoTierQuestionJson(n)
      : shortAnswer
        ? shortQuestionJson(n)
        : questionJson(n);
  return {
    ...base,
    verification_claims: [
      { type: "numeric_eval", expression: `${String(n)}+${String(n)}`, expected: "99" },
    ],
  };
}

// One figure per question of a batch, in turn. A measure repeats a number of question n's stem.
function figureFor(n: number): unknown {
  const figures = [
    { kind: "circle", center: "O", radius: { label: `${String(n)} cm` } },
    {
      kind: "table",
      headers: ["Nilai", "7", "8", "9"],
      rows: [["Banyak siswa", "4", "9", "7"]],
    },
    {
      kind: "triangle",
      points: ["A", "B", "C"],
      sides: [{ label: `${String(n)} cm` }, { label: `${String(n)} cm` }, { label: "x" }],
      rightAngleAt: "B",
    },
    {
      kind: "bar_chart",
      categories: ["Senin", "Selasa", "Rabu", "Kamis"],
      series: [{ values: [12, 18, 9, 15] }],
      yLabel: "Buku",
    },
    {
      kind: "coordinate",
      x: [-5, 5],
      y: [-5, 5],
      points: [{ x: 2, y: 3, label: "P" }],
      functions: [{ type: "linear", m: 2, c: -1 }],
    },
  ];
  return figures[(n - 1) % figures.length];
}

function figureBatch(count: number): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) => ({
      ...questionJson(i + 1),
      figure: figureFor(i + 1),
    })),
  });
}

function storyBatch(count: number): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) => {
      const question = questionJson(i + 1);
      return {
        ...question,
        // The story names both chosen words: a word it does not name is not drawn.
        stem_md: `Sebuah kebun dengan pohon mangga ada di belakang rumah. ${question.stem_md}`,
        scene_words: ["kebun", "pohon"],
      };
    }),
  });
}

/** The stimulus of every scripted set. */
export const E2E_STIMULUS = "Tarif parkir di pasar adalah Rp2.000 per jam.";

const withStimulus = (batch: string) =>
  JSON.stringify({
    stimulus: { body_md: E2E_STIMULUS },
    ...(JSON.parse(batch) as object),
  });

function noAnswer(scenario: Scenario, task: E2eTask, callIndex: number): Error {
  return new Error(
    `e2e scripted AI: scenario=${scenario} task=${task} call=${String(callIndex)} has no scripted answer`,
  );
}

// The text a provider returns for the callIndex-th call (from 0, per task, since the last
// reset) of `task` in `scenario`, or the Error it throws. Never undefined: a call nobody
// scripted is an Error that names the scenario, task and index (the caller throws it).
export function answerFor(
  scenario: Scenario,
  task: E2eTask,
  callIndex: number,
  context: AnswerContext = {},
): string | Error {
  const missing = noAnswer(scenario, task, callIndex);

  // The materials and solver calls answer the same in every scenario.
  switch (task) {
    case "ocr_page":
      return ocrAnswer();
    case "extract_problem":
      return extractAnswer();
    case "propose_structure":
      return context.pageCount === undefined
        ? missing
        : structureAnswer(context.pageCount, context.topicKey ?? null);
    case "solve_problem":
    case "alternative_method":
      return context.addends === undefined
        ? missing
        : solutionAnswer(context.addends, task === "alternative_method");
    case "solve_cross_check":
      return context.addends === undefined ? missing : crossCheckAnswer(context.addends);
    default:
      break;
  }

  // Material mode: every question cites the prompt's passages (the scenario may invent one).
  const cite = (batch: string) =>
    context.passageIds && context.passageIds.length > 0
      ? withCitations(batch, context.passageIds, scenario === "invented_citation")
      : batch;
  const written = topicAnswer(scenario, task, callIndex, context, missing);
  const answer =
    context.set && typeof written === "string" && written.startsWith("{")
      ? withStimulus(written)
      : written;
  return task !== "solver" && typeof answer === "string" && answer.startsWith("{")
    ? cite(answer)
    : answer;
}

function topicAnswer(
  scenario: Scenario,
  task: E2eTask,
  callIndex: number,
  context: AnswerContext,
  missing: Error,
): string | Error {
  if (task === "solver") {
    if (context.truths) {
      return JSON.stringify({ truths: context.truths, steps: ["Hitung hasilnya."] });
    }
    if (context.pairs) {
      return JSON.stringify({ pairs: context.pairs, steps: ["Hitung hasilnya."] });
    }
    if (context.n === undefined) return missing;
    // Agrees with the marked key and value of question n (B when the prompt shows no options).
    const solved = solverJson(context.label ?? "B", String(2 * context.n));
    return JSON.stringify(
      context.reasonLabel ? { ...solved, reasonLabel: context.reasonLabel } : solved,
    );
  }

  const batchOf = context.complex
    ? complexBatchJson
    : context.matching
      ? matchingBatchJson
      : context.essay
        ? essayBatchJson
        : context.twoTier
          ? twoTierBatchJson
          : context.shortAnswer
            ? shortBatchJson
            : batchJson;
  const wrong = (n: number) => contradicted(n, context);
  if (task === "regenerate") {
    if (scenario === "wrong_key_persistent") {
      return JSON.stringify({ questions: [wrong(1)] });
    }
    return batchOf(1);
  }

  const count = context.count;
  if (count === undefined) return missing;
  switch (scenario) {
    case "valid":
    case "invented_citation":
      return batchOf(count);
    case "figures":
      return figureBatch(count);
    case "stories":
      return storyBatch(count);
    case "malformed_repairable":
      // Call 0 is rejected, the repair (call 1) and any later call (a retried job) succeed.
      return callIndex === 0 ? "not json" : batchOf(count);
    case "malformed_twice":
      // Every call is rejected: the job is retried by the queue (max_attempts 3), and each
      // attempt must end as invalid_output, so there is no index at which this recovers.
      return "not json";
    case "wrong_key_persistent": {
      // Steady state for every call: question 1 stays contradicted.
      const questions = (JSON.parse(batchOf(count)) as { questions: unknown[] })
        .questions;
      questions[0] = wrong(1);
      return JSON.stringify({ questions });
    }
    case "rate_limited":
      if (callIndex === 0) {
        return new AiProviderError("rate_limited", E2E_RATE_LIMIT_MESSAGE, {
          status: 429,
          retryAfterMs: 60_000,
        });
      }
      return batchOf(count);
  }
}
