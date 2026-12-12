// One generation call for whichever type a batch asks for: its prompt, its parser, its version.
import type { createGateway } from "@/lib/ai";
import {
  compareValues,
  complexChoiceBatchSchema,
  essayBatchSchema,
  matchingBatchSchema,
  twoTierBatchSchema,
  readStoredBody,
  shortAnswerBatchSchema,
  type BuiltQuestionType,
  type ComplexChoiceBatch,
  type EssayBatch,
  type MatchingBatch,
  type TwoTierBatch,
  type GeneratedQuestion,
  type ShortAnswerBatch,
} from "@/features/question-types";
import { matchType } from "@/lib/match-type";
import {
  generateMultipleChoiceBatch,
  parseMultipleChoiceBatch,
  effectiveDataClass,
  type GenerateMcOptions,
} from "./generate-mc";
import { findInvalidMathSpans } from "./katex-check";
import { FIGURE_RULES_VERSION } from "./prompts/figure-rules.id";
import {
  buildGenerateEssayPrompt,
  buildRegenerateEssayPrompt,
  essayPromptVersion,
  REGENERATE_ESSAY_PROMPT_VERSION,
} from "./prompts/blocks/essay";
import {
  buildGenerateComplexChoicePrompt,
  buildRegenerateComplexChoicePrompt,
  complexChoicePromptVersion,
  complexVariantOf,
  REGENERATE_COMPLEX_CHOICE_PROMPT_VERSION,
} from "./prompts/blocks/complex-choice";
import {
  buildGenerateMatchingPrompt,
  buildRegenerateMatchingPrompt,
  matchingPromptVersion,
  REGENERATE_MATCHING_PROMPT_VERSION,
} from "./prompts/blocks/matching";
import {
  buildGenerateShortAnswerPrompt,
  buildRegenerateShortAnswerPrompt,
  HITUNGAN_VARIANT,
  REGENERATE_SHORT_ANSWER_PROMPT_VERSION,
  shortAnswerPromptVersion,
} from "./prompts/blocks/short-answer";
import {
  buildGenerateTwoTierPrompt,
  buildRegenerateTwoTierPrompt,
  REGENERATE_TWO_TIER_PROMPT_VERSION,
  twoTierPromptVersion,
} from "./prompts/blocks/two-tier";
import { promptVersionOf, type GenerateMcParams } from "./prompts/generate-mc.id";
import {
  buildRegenerateMcPrompt,
  REGENERATE_MC_PROMPT_VERSION,
  type RegenerationInput,
} from "./prompts/regenerate-mc.id";

type TypeTag = { [K in BuiltQuestionType]: { type: K } }[BuiltQuestionType];
const tag = (type: BuiltQuestionType) => ({ type });

export function parseShortAnswerBatch(raw: unknown): ShortAnswerBatch {
  const batch = shortAnswerBatchSchema.parse(raw);
  const invalidSpans = batch.questions.flatMap((question) =>
    [
      question.stem_md,
      question.explanation_md,
      question.answer.display_md,
      ...question.steps,
    ].flatMap((text) => findInvalidMathSpans(text)),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  // An accepted form or a unit that cannot be read is dropped, not repaired: the answer itself
  // is still good.
  const readable = (text: string) => findInvalidMathSpans(text).length === 0;
  for (const question of batch.questions) {
    const { machine, unit } = question.answer;
    if (unit !== undefined && !readable(unit)) delete question.answer.unit;
    question.accepted = question.accepted.filter(
      (form) =>
        readable(form) &&
        compareValues(form, machine, { b: "machine", unit }) !== "unknown",
    );
  }
  return batch;
}

async function generateShortAnswerBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions,
) {
  const { system, prompt } = buildGenerateShortAnswerPrompt(params);
  const result = await gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseShortAnswerBatch,
  });
  return {
    ...result,
    value: { questions: withVariant(result.value, params.variant) },
  };
}

// The variant is the teacher's choice, not the model's.
const withVariant = (batch: ShortAnswerBatch, variant: string | undefined) =>
  batch.questions.map((question) => ({
    ...question,
    hitungan: variant === HITUNGAN_VARIANT,
  }));

export function parseComplexChoiceBatch(raw: unknown): ComplexChoiceBatch {
  const batch = complexChoiceBatchSchema.parse(raw);
  const invalidSpans = batch.questions.flatMap((question) =>
    [
      question.stem_md,
      question.explanation_md,
      ...question.statements.flatMap((s) => [s.text_md, s.mistake_md ?? ""]),
      ...question.steps,
    ].flatMap((text) => findInvalidMathSpans(text)),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  return batch;
}

const withComplexVariant = (batch: ComplexChoiceBatch, variant: string | undefined) =>
  batch.questions.map((question) => ({
    ...question,
    variant: complexVariantOf(variant),
  }));

async function generateComplexChoiceBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions,
) {
  const { system, prompt } = buildGenerateComplexChoicePrompt(params);
  const result = await gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseComplexChoiceBatch,
  });
  return {
    ...result,
    value: { questions: withComplexVariant(result.value, params.variant) },
  };
}

export function parseEssayBatch(raw: unknown): EssayBatch {
  const batch = essayBatchSchema.parse(raw);
  const invalidSpans = batch.questions.flatMap((question) =>
    [
      question.stem_md,
      question.explanation_md,
      question.answer.display_md,
      ...question.key_points,
      ...question.steps,
    ].flatMap((text) => findInvalidMathSpans(text)),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  // An unreadable unit is dropped: the answer itself is still good.
  for (const question of batch.questions) {
    const { unit } = question.answer;
    if (unit !== undefined && findInvalidMathSpans(unit).length > 0) {
      delete question.answer.unit;
    }
  }
  return batch;
}

async function generateEssayBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions,
) {
  const { system, prompt } = buildGenerateEssayPrompt(params);
  return gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseEssayBatch,
  });
}

export function parseMatchingBatch(raw: unknown): MatchingBatch {
  const batch = matchingBatchSchema.parse(raw);
  const invalidSpans = batch.questions.flatMap((question) =>
    [
      question.stem_md,
      question.explanation_md,
      ...question.premises.map((p) => p.text_md),
      ...question.responses,
      ...question.steps,
    ].flatMap((text) => findInvalidMathSpans(text)),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  return batch;
}

async function generateMatchingBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions,
) {
  const { system, prompt } = buildGenerateMatchingPrompt(params);
  return gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseMatchingBatch,
  });
}

export function parseTwoTierBatch(raw: unknown): TwoTierBatch {
  const batch = twoTierBatchSchema.parse(raw);
  const invalidSpans = batch.questions.flatMap((question) =>
    [
      question.stem_md,
      question.explanation_md,
      question.answer.display_md,
      ...[...question.options, ...question.reason.options].flatMap((o) => [
        o.text_md,
        o.mistake_md ?? "",
      ]),
      ...question.steps,
    ].flatMap((text) => findInvalidMathSpans(text)),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  return batch;
}

async function generateTwoTierBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions,
) {
  const { system, prompt } = buildGenerateTwoTierPrompt(params);
  return gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseTwoTierBatch,
  });
}

/** The composition variant a stored version was written for, if any. */
export function variantOf(type: BuiltQuestionType, parts: unknown): string | undefined {
  const body = readStoredBody(type, {
    stemMd: "",
    options: [],
    answer: {},
    explanationMd: "",
    steps: [],
    parts,
  });
  if (body?.type === "complex_choice") return body.variant ?? undefined;
  return body?.type === "short_answer" && body.hitungan ? HITUNGAN_VARIANT : undefined;
}

// A figure the teacher did not ask for is dropped before anything looks at it.
const withoutFigure = (question: GeneratedQuestion): GeneratedQuestion => ({
  ...question,
  figure: undefined,
});

export async function generateBatchOf(
  type: BuiltQuestionType,
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions = {},
): Promise<{
  provider: string;
  model: string;
  value: { questions: GeneratedQuestion[] };
}> {
  const result = await matchType<
    TypeTag,
    Promise<{
      provider: string;
      model: string;
      value: { questions: GeneratedQuestion[] };
    }>
  >(tag(type), {
    multiple_choice: () => generateMultipleChoiceBatch(gateway, params, options),
    short_answer: () => generateShortAnswerBatch(gateway, params, options),
    complex_choice: () => generateComplexChoiceBatch(gateway, params, options),
    essay: () => generateEssayBatch(gateway, params, options),
    matching: () => generateMatchingBatch(gateway, params, options),
    two_tier: () => generateTwoTierBatch(gateway, params, options),
  });
  if (params.figures) return result;
  const questions = result.value.questions.map(withoutFigure);
  return { ...result, value: { questions } };
}

const withFigureRules = (version: string, figures: boolean | undefined) =>
  figures ? `${version}+${FIGURE_RULES_VERSION}` : version;

/** The version a generation prompt of this type is recorded under. */
export function generationPromptVersion(
  type: BuiltQuestionType,
  params: GenerateMcParams,
): string {
  const version = matchType<TypeTag, string>(tag(type), {
    multiple_choice: () => promptVersionOf(params),
    short_answer: () => shortAnswerPromptVersion(params),
    complex_choice: () => complexChoicePromptVersion(params),
    essay: () => essayPromptVersion(params),
    matching: () => matchingPromptVersion(params),
    two_tier: () => twoTierPromptVersion(params),
  });
  return withFigureRules(version, params.figures);
}

interface Regeneration {
  system: string;
  prompt: string;
  promptVersion: string;
  parse: (raw: unknown) => { questions: GeneratedQuestion[] };
}

/** A teacher's regeneration of one question: its prompt, parser and recorded version. */
export function regenerationOf(
  type: BuiltQuestionType,
  input: RegenerationInput,
): Regeneration {
  const regeneration = matchType<TypeTag, Regeneration>(tag(type), {
    multiple_choice: () => ({
      ...buildRegenerateMcPrompt(input),
      promptVersion: REGENERATE_MC_PROMPT_VERSION,
      parse: parseMultipleChoiceBatch,
    }),
    short_answer: () => ({
      ...buildRegenerateShortAnswerPrompt(input),
      promptVersion: REGENERATE_SHORT_ANSWER_PROMPT_VERSION,
      parse: (raw) => ({
        questions: withVariant(parseShortAnswerBatch(raw), input.pack.variant),
      }),
    }),
    two_tier: () => ({
      ...buildRegenerateTwoTierPrompt(input),
      promptVersion: REGENERATE_TWO_TIER_PROMPT_VERSION,
      parse: parseTwoTierBatch,
    }),
    matching: () => ({
      ...buildRegenerateMatchingPrompt(input),
      promptVersion: REGENERATE_MATCHING_PROMPT_VERSION,
      parse: parseMatchingBatch,
    }),
    essay: () => ({
      ...buildRegenerateEssayPrompt(input),
      promptVersion: REGENERATE_ESSAY_PROMPT_VERSION,
      parse: parseEssayBatch,
    }),
    complex_choice: () => ({
      ...buildRegenerateComplexChoicePrompt(input),
      promptVersion: REGENERATE_COMPLEX_CHOICE_PROMPT_VERSION,
      parse: (raw) => ({
        questions: withComplexVariant(parseComplexChoiceBatch(raw), input.pack.variant),
      }),
    }),
  });
  const figures = input.pack.figures;
  return {
    ...regeneration,
    promptVersion: withFigureRules(regeneration.promptVersion, figures),
    parse: figures
      ? regeneration.parse
      : (raw) => ({ questions: regeneration.parse(raw).questions.map(withoutFigure) }),
  };
}
