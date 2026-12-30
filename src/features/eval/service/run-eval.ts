import type { createGateway } from "@/lib/ai/gateway";
import type { Grade } from "@/lib/grades";
import type { AiCallLogger, AiCallRecord } from "@/lib/ai/logging";
import {
  decidingClaims,
  generateBatchOf,
  solveComplexChoice,
  solveIndependent,
  solveShortAnswer,
  solveMatching,
  solveTwoTier,
} from "@/features/generation";
import { z } from "zod";
import {
  claimSchema,
  compareValues,
  responseLabel,
  stimulusText,
  typeDef,
  type BuiltQuestionType,
  type GeneratedQuestion,
  type MultipleChoiceQuestion,
  type OptionLabel,
} from "@/features/question-types";
import { evaluateClaim, verifyClaims } from "@/features/verification";
import { plantError } from "./planted-errors";
import type {
  GoldenGenerationSpec,
  GoldenSolverProblem,
} from "../schema/golden-set-schema";

export class InMemoryAiCallLog implements AiCallLogger {
  readonly entries: AiCallRecord[] = [];

  record(entry: AiCallRecord): Promise<void> {
    this.entries.push(entry);
    return Promise.resolve();
  }
}

export interface GenerationItemResult {
  specId: string;
  ok: boolean;
  schemaValid: boolean;
  type: BuiltQuestionType;
  question?: GeneratedQuestion;
  // The checks a generated question must pass (D-052); empty when it passes.
  structuralFindings?: string[];
  keyAccuracyVerified?: boolean;
  plantedErrorCaught?: boolean;
  plantedErrorCheckError?: string;
  crossCheckAgreed?: boolean;
  crossCheckError?: string;
  tokensPrompt?: number;
  tokensCompletion?: number;
  latencyMs?: number;
  error?: string;
}

function sumCallWindow(
  callLog: AiCallRecord[],
  from: number,
): { promptTokens: number; completionTokens: number; latencyMs: number } {
  const slice = callLog.slice(from);
  return {
    promptTokens: slice.reduce((sum, c) => sum + (c.promptTokens ?? 0), 0),
    completionTokens: slice.reduce((sum, c) => sum + (c.completionTokens ?? 0), 0),
    latencyMs: slice.reduce((sum, c) => sum + c.latencyMs, 0),
  };
}

function optionTextByLabel(
  options: { label: OptionLabel; text_md: string }[],
  label: OptionLabel,
): string {
  const found = options.find((o) => o.label === label);
  if (!found) throw new Error(`Pilihan berlabel ${label} tidak ditemukan.`);
  return found.text_md;
}

const fourTexts = (
  options: { label: OptionLabel; text_md: string }[],
): [string, string, string, string] => [
  optionTextByLabel(options, "A"),
  optionTextByLabel(options, "B"),
  optionTextByLabel(options, "C"),
  optionTextByLabel(options, "D"),
];

// Whether the independent solver reaches the same answer, by the type of the question.
async function solverAgrees(
  gateway: ReturnType<typeof createGateway>,
  question: GeneratedQuestion,
): Promise<boolean> {
  if ("statements" in question) {
    const solved = await solveComplexChoice(gateway, {
      questionStemMd: question.stem_md,
      multiSelect: question.variant === "multi_select",
      statementTexts_md: question.statements.map((s) => s.text_md),
      dataClass: "C0",
    });
    return question.statements.every((s, i) => solved.value.truths[i] === s.correct);
  }
  if ("premises" in question) {
    const solved = await solveMatching(gateway, {
      questionStemMd: question.stem_md,
      premiseTexts_md: question.premises.map((p) => p.text_md),
      responseTexts_md: question.responses,
      dataClass: "C0",
    });
    return question.premises.every(
      (p, i) => solved.value.pairs[i] === responseLabel(p.response),
    );
  }
  if ("reason" in question) {
    const solved = await solveTwoTier(gateway, {
      questionStemMd: question.stem_md,
      optionTexts_md: fourTexts(question.options),
      reasonTexts_md: fourTexts(question.reason.options),
      dataClass: "C0",
    });
    return (
      solved.value.correctLabel === question.correctLabel &&
      solved.value.reasonLabel === question.reason.correctLabel
    );
  }
  if (!isMultipleChoice(question)) {
    const solved = await solveShortAnswer(gateway, {
      questionStemMd: question.stem_md,
      essay: "key_points" in question,
      unit: question.answer.unit ?? null,
      dataClass: "C0",
    });
    const verdict = compareValues(solved.value.answer.machine, question.answer.machine, {
      a: "machine",
      b: "machine",
      unit: question.answer.unit,
    });
    return verdict === "equal";
  }
  const solved = await solveIndependent(gateway, {
    questionStemMd: question.stem_md,
    optionTexts_md: fourTexts(question.options),
    dataClass: "C0",
  });
  return solved.value.correctLabel === question.correctLabel;
}

/** The claims and the answer as they would be stored, whatever the type calls them. */
export function storedKey(type: BuiltQuestionType, question: GeneratedQuestion) {
  const columns = typeDef(type).toVersion(question);
  return {
    claims: z.array(claimSchema).parse(columns.verificationClaims),
    answer: columns.answer as { display_md: string; machine: string },
  };
}

export const isMultipleChoice = (
  question: GeneratedQuestion,
): question is MultipleChoiceQuestion => "options" in question;

const topicKeyOf = (grade: Grade, stableKey: string) => `${String(grade)}:${stableKey}`;

/**
 * The curriculum's scope notes by grade and topic key: one key may exist in two grades. A golden
 * item written for a topic the catalogue has since replaced gets its successor's notes.
 */
export function scopeNotesByTopic(
  topics: readonly {
    grade: Grade;
    stableKey: string;
    scopeNotes: string;
    replaces?: readonly { grade: Grade; stableKey: string }[] | undefined;
  }[],
): Map<string, string> {
  const replaced = topics.flatMap((t) =>
    (t.replaces ?? []).map(
      (old) => [topicKeyOf(old.grade, old.stableKey), t.scopeNotes] as const,
    ),
  );
  const current = topics.map(
    (t) => [topicKeyOf(t.grade, t.stableKey), t.scopeNotes] as const,
  );
  // A current topic wins over a replaced one with the same grade and key.
  return new Map([...replaced, ...current]);
}

export async function scoreGenerationSpec(
  gateway: ReturnType<typeof createGateway>,
  spec: GoldenGenerationSpec,
  topicScopeNotes: Map<string, string>,
  callLog: AiCallRecord[],
): Promise<GenerationItemResult> {
  const scopeNotes = topicScopeNotes.get(topicKeyOf(spec.grade, spec.topicStableKey));
  const type = spec.type;
  if (scopeNotes === undefined) {
    return {
      specId: spec.id,
      type,
      ok: false,
      schemaValid: false,
      error: `Tidak ditemukan cakupan topik untuk ${spec.topicStableKey} kelas ${String(spec.grade)}.`,
    };
  }

  const before = callLog.length;
  let question: GeneratedQuestion;
  let stimulus = "";
  try {
    const generated = await generateBatchOf(type, gateway, {
      ...(spec.variant ? { variant: spec.variant } : {}),
      grade: spec.grade,
      topicTitle: spec.topicTitle,
      topicScopeNotes: scopeNotes,
      difficulty: spec.difficulty,
      count: spec.count,
      style: "kontekstual",
      levels: Array.from({ length: spec.count }, () => "mots" as const),
      ...(spec.stimulusSet ? { stimulusSet: true } : {}),
      dataClass: "C0",
    });
    question = generated.value.questions[0];
    const shared = generated.value.stimulus;
    if (shared) stimulus = stimulusText({ bodyMd: shared.body_md });
  } catch (error) {
    const totals = sumCallWindow(callLog, before);
    return {
      specId: spec.id,
      type,
      ok: false,
      schemaValid: false,
      tokensPrompt: totals.promptTokens,
      tokensCompletion: totals.completionTokens,
      latencyMs: totals.latencyMs,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const structuralFindings = typeDef(type)
    .structuralChecks(question)
    .map((finding) => finding.code);
  // The claims that decide this type's status (a short answer's must be about its answer).
  const { claims, answer } = storedKey(type, question);
  const deciding = decidingClaims(type, claims.map(evaluateClaim), answer.machine).map(
    (result) => result.claim,
  );
  const verification = verifyClaims(deciding);
  const keyAccuracyVerified = verification.status === "terverifikasi";

  // A planted-error check failure (no corruption offset makes the claim fail,
  // or evaluateClaim itself throws for a claim shape it can't handle) must not
  // discard a generation that already succeeded — same reasoning as the
  // cross-check try/catch below. Leaves plantedErrorCaught unset, which
  // runEval's plantedEligible filter already excludes.
  let plantedErrorCaught: boolean | undefined;
  let plantedErrorCheckError: string | undefined;
  if (keyAccuracyVerified) {
    try {
      const mutated = plantError({ verification_claims: deciding });
      const mutatedVerification = verifyClaims(mutated.verification_claims);
      plantedErrorCaught = mutatedVerification.status === "ketidaksesuaian";
    } catch (error) {
      plantedErrorCheckError = error instanceof Error ? error.message : String(error);
    }
  }

  // A cross-check failure (quota, its own schema failure, ...) must not discard
  // a generation that already succeeded — it only leaves crossCheckAgreed unset,
  // which runEval's crossCheckEligible filter already excludes.
  let crossCheckAgreed: boolean | undefined;
  let crossCheckError: string | undefined;
  try {
    // A question of a set cannot be solved without its stimulus.
    crossCheckAgreed = await solverAgrees(
      gateway,
      stimulus
        ? { ...question, stem_md: `${stimulus}\n\n${question.stem_md}` }
        : question,
    );
  } catch (error) {
    crossCheckError = error instanceof Error ? error.message : String(error);
  }

  const totals = sumCallWindow(callLog, before);
  return {
    specId: spec.id,
    type,
    ok: true,
    schemaValid: true,
    question,
    structuralFindings,
    keyAccuracyVerified,
    plantedErrorCaught,
    plantedErrorCheckError,
    crossCheckAgreed,
    crossCheckError,
    tokensPrompt: totals.promptTokens,
    tokensCompletion: totals.completionTokens,
    latencyMs: totals.latencyMs,
  };
}

export interface SolverItemResult {
  problemId: string;
  ok: boolean;
  correct: boolean;
  tokensPrompt?: number;
  tokensCompletion?: number;
  latencyMs?: number;
  error?: string;
}

export async function scoreSolverProblem(
  gateway: ReturnType<typeof createGateway>,
  problem: GoldenSolverProblem,
  callLog: AiCallRecord[],
): Promise<SolverItemResult> {
  const before = callLog.length;
  try {
    const solved = await solveIndependent(gateway, {
      questionStemMd: problem.stem_md,
      optionTexts_md: [
        optionTextByLabel(problem.options, "A"),
        optionTextByLabel(problem.options, "B"),
        optionTextByLabel(problem.options, "C"),
        optionTextByLabel(problem.options, "D"),
      ],
      dataClass: "C0",
    });
    const totals = sumCallWindow(callLog, before);
    return {
      problemId: problem.id,
      ok: true,
      correct: solved.value.correctLabel === problem.correctLabel,
      tokensPrompt: totals.promptTokens,
      tokensCompletion: totals.completionTokens,
      latencyMs: totals.latencyMs,
    };
  } catch (error) {
    const totals = sumCallWindow(callLog, before);
    return {
      problemId: problem.id,
      ok: false,
      correct: false,
      tokensPrompt: totals.promptTokens,
      tokensCompletion: totals.completionTokens,
      latencyMs: totals.latencyMs,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

export interface EvalReport {
  generatedAt: string;
  provider: "fake" | "real";
  thresholds: { correctKeys: number; plantedErrorsCaught: number; schemaValid: number };
  generation: GenerationItemResult[];
  solver: SolverItemResult[];
  summary: {
    schemaValidRate: number;
    keyAccuracyRate: number;
    plantedErrorCatchRate: number;
    crossCheckAgreementRate: number;
    solverAccuracyRate: number;
    totalTokens: number;
    avgLatencyMs: number;
  };
}

export interface RunEvalOptions {
  provider: "fake" | "real";
  now?: () => string;
  // Pause after each golden-set item (generation and solver) so real-provider
  // runs stay under the per-minute token budget. Omitted means no pause.
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

function rate(count: number, total: number): number {
  return total === 0 ? 0 : count / total;
}

export async function runEval(
  gateway: ReturnType<typeof createGateway>,
  generationSpecs: GoldenGenerationSpec[],
  solverProblems: GoldenSolverProblem[],
  topicScopeNotes: Map<string, string>,
  callLog: AiCallRecord[],
  options: RunEvalOptions,
): Promise<EvalReport> {
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  const generation: GenerationItemResult[] = [];
  for (const spec of generationSpecs) {
    generation.push(await scoreGenerationSpec(gateway, spec, topicScopeNotes, callLog));
    if (options.delayMs) await sleep(options.delayMs);
  }

  const solver: SolverItemResult[] = [];
  for (const problem of solverProblems) {
    solver.push(await scoreSolverProblem(gateway, problem, callLog));
    if (options.delayMs) await sleep(options.delayMs);
  }

  const schemaValidCount = generation.filter((g) => g.schemaValid).length;
  const keyAccurateCount = generation.filter((g) => g.keyAccuracyVerified).length;
  const plantedEligible = generation.filter((g) => g.plantedErrorCaught !== undefined);
  const plantedCaughtCount = plantedEligible.filter((g) => g.plantedErrorCaught).length;
  const crossCheckEligible = generation.filter((g) => g.crossCheckAgreed !== undefined);
  const crossCheckAgreedCount = crossCheckEligible.filter(
    (g) => g.crossCheckAgreed,
  ).length;
  const solverCorrectCount = solver.filter((s) => s.correct).length;

  const allItems: (GenerationItemResult | SolverItemResult)[] = [
    ...generation,
    ...solver,
  ];
  const totalTokens = allItems.reduce(
    (sum, item) => sum + (item.tokensPrompt ?? 0) + (item.tokensCompletion ?? 0),
    0,
  );
  const totalLatency = allItems.reduce((sum, item) => sum + (item.latencyMs ?? 0), 0);

  return {
    generatedAt: (options.now ?? (() => new Date().toISOString()))(),
    provider: options.provider,
    thresholds: { correctKeys: 0.9, plantedErrorsCaught: 0.9, schemaValid: 0.98 },
    generation,
    solver,
    summary: {
      schemaValidRate: rate(schemaValidCount, generation.length),
      keyAccuracyRate: rate(keyAccurateCount, generation.length),
      plantedErrorCatchRate: rate(plantedCaughtCount, plantedEligible.length),
      crossCheckAgreementRate: rate(crossCheckAgreedCount, crossCheckEligible.length),
      solverAccuracyRate: rate(solverCorrectCount, solver.length),
      totalTokens,
      avgLatencyMs: rate(totalLatency, allItems.length),
    },
  };
}
