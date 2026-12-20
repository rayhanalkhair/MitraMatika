import { z } from "zod";
import { OPTION_LABELS, responseLabel } from "@/features/question-types";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import type { AiUsage, createGateway } from "@/lib/ai";
import { findInvalidMathSpans } from "./katex-check";
import {
  buildSolveComplexChoicePrompt,
  buildSolveIndependentPrompt,
  buildSolveMatchingPrompt,
  buildSolveShortAnswerPrompt,
  buildSolveTwoTierPrompt,
  type SolveComplexChoiceParams,
  type SolveTwoTierParams,
  type SolveIndependentParams,
  type SolveMatchingParams,
  type SolveShortAnswerParams,
} from "./prompts/solve-independent.id";

export type { SolveIndependentParams } from "./prompts/solve-independent.id";

// null: no option holds the solver's own answer , which the cross-check counts as a
// contradiction instead of forcing a pick of the nearest option.
const solveIndependentResultSchema = z.object({
  correctLabel: z.enum(OPTION_LABELS).nullable(),
  answer: z.object({
    display_md: z.string().min(1).transform(normalizeAiText),
    machine: z.string().min(1).max(300),
  }),
  steps: z.array(z.string().min(1).transform(normalizeAiText)).min(1),
});

export type SolveIndependentResult = z.infer<typeof solveIndependentResultSchema>;

const solveTwoTierResultSchema = solveIndependentResultSchema.extend({
  reasonLabel: z.enum(OPTION_LABELS),
});

export type SolveTwoTierResult = z.infer<typeof solveTwoTierResultSchema>;

const solveShortAnswerResultSchema = solveIndependentResultSchema.omit({
  correctLabel: true,
});

export type SolveShortAnswerResult = z.infer<typeof solveShortAnswerResultSchema>;

// One judgement for each statement, in order: a list of another length is unusable.
const solveComplexChoiceResultSchema = (count: number) =>
  z.object({
    truths: z.array(z.boolean()).length(count),
    steps: z.array(z.string().min(1).transform(normalizeAiText)).min(1),
  });

export type SolveComplexChoiceResult = z.infer<
  ReturnType<typeof solveComplexChoiceResultSchema>
>;

// One letter of the printed list for each premise, in order.
const solveMatchingResultSchema = (premises: number, responses: number) =>
  z.object({
    pairs: z
      .array(z.enum(Array.from({ length: responses }, (_, i) => responseLabel(i))))
      .length(premises),
    steps: z.array(z.string().min(1).transform(normalizeAiText)).min(1),
  });

export type SolveMatchingResult = z.infer<ReturnType<typeof solveMatchingResultSchema>>;

export interface SolveIndependentOptions {
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsage) => void;
}

// The solver's working must be readable too: unreadable math is repaired once by the gateway.
function checkMath<T extends SolveShortAnswerResult>(result: T): T {
  const invalidSpans = [
    ...findInvalidMathSpans(result.answer.display_md),
    ...result.steps.flatMap((step) => findInvalidMathSpans(step)),
  ];
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  return result;
}

export async function solveIndependent(
  gateway: ReturnType<typeof createGateway>,
  params: SolveIndependentParams,
  options: SolveIndependentOptions = {},
) {
  const { system, prompt } = buildSolveIndependentPrompt(params);

  return gateway.generate({
    task: "solve_independent",
    dataClass: params.dataClass,
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw: unknown): SolveIndependentResult =>
      checkMath(solveIndependentResultSchema.parse(raw)),
  });
}

export async function solveComplexChoice(
  gateway: ReturnType<typeof createGateway>,
  params: SolveComplexChoiceParams,
  options: SolveIndependentOptions = {},
) {
  const { system, prompt } = buildSolveComplexChoicePrompt(params);
  const schema = solveComplexChoiceResultSchema(params.statementTexts_md.length);

  return gateway.generate({
    task: "solve_independent",
    dataClass: params.dataClass,
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw: unknown): SolveComplexChoiceResult => {
      const result = schema.parse(raw);
      const invalid = result.steps.flatMap((step) => findInvalidMathSpans(step));
      if (invalid.length > 0) {
        throw new Error(
          `Ditemukan notasi matematika yang tidak valid: ${invalid.join(", ")}`,
        );
      }
      return result;
    },
  });
}

export async function solveMatching(
  gateway: ReturnType<typeof createGateway>,
  params: SolveMatchingParams,
  options: SolveIndependentOptions = {},
) {
  const { system, prompt } = buildSolveMatchingPrompt(params);
  const schema = solveMatchingResultSchema(
    params.premiseTexts_md.length,
    params.responseTexts_md.length,
  );

  return gateway.generate({
    task: "solve_independent",
    dataClass: params.dataClass,
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw: unknown): SolveMatchingResult => {
      const result = schema.parse(raw);
      const invalid = result.steps.flatMap((step) => findInvalidMathSpans(step));
      if (invalid.length > 0) {
        throw new Error(
          `Ditemukan notasi matematika yang tidak valid: ${invalid.join(", ")}`,
        );
      }
      return result;
    },
  });
}

export async function solveShortAnswer(
  gateway: ReturnType<typeof createGateway>,
  params: SolveShortAnswerParams,
  options: SolveIndependentOptions = {},
) {
  const { system, prompt } = buildSolveShortAnswerPrompt(params);

  return gateway.generate({
    task: "solve_independent",
    dataClass: params.dataClass,
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw: unknown): SolveShortAnswerResult =>
      checkMath(solveShortAnswerResultSchema.parse(raw)),
  });
}

export async function solveTwoTier(
  gateway: ReturnType<typeof createGateway>,
  params: SolveTwoTierParams,
  options: SolveIndependentOptions = {},
) {
  const { system, prompt } = buildSolveTwoTierPrompt(params);

  return gateway.generate({
    task: "solve_independent",
    dataClass: params.dataClass,
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw: unknown): SolveTwoTierResult =>
      checkMath(solveTwoTierResultSchema.parse(raw)),
  });
}
