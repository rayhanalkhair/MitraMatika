// One generation call for whichever type a batch asks for: its prompt, its parser, its version.
import type { createGateway } from "@/lib/ai";
import {
  compareValues,
  complexChoiceBatchSchema,
  essayBatchSchema,
  figureFindings,
  mentionsFigure,
  matchingBatchSchema,
  twoTierBatchSchema,
  readStoredBody,
  shortAnswerBatchSchema,
  type AiFigure,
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
  parseMultipleChoiceBatch,
  effectiveDataClass,
  type GenerateMcOptions,
} from "./generate-mc";
import { commaDecimals } from "./comma-decimals";
import { findInvalidMathSpans } from "./katex-check";
import { parseStimulusSet, type GeneratedStimulus } from "../schema/stimulus-set";
import {
  STIMULUS_SET_PROMPT_VERSION,
  withStimulusSetRules,
} from "./prompts/blocks/stimulus-set";
import { FIGURE_RULES_VERSION } from "./prompts/figure-rules.id";
import { SCENE_WORDS_VERSION } from "./prompts/scene-words.id";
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
import {
  buildGenerateMcPrompt,
  promptVersionOf,
  type GenerateMcParams,
} from "./prompts/generate-mc.id";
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
const withoutFigure = <T extends { figure?: unknown }>(item: T): T => ({
  ...item,
  figure: undefined,
});

// A figure that cannot be used does not cost a question whose text stands without it.
const withoutUnusableFigure = (question: GeneratedQuestion): GeneratedQuestion =>
  figureFindings(question).length > 0 && !mentionsFigure(question.stem_md)
    ? withoutFigure(question)
    : question;

/** The fields of the answer's figures that could not be read, one per figure and field. */
const unreadableIn = (items: readonly { figure?: AiFigure }[]) =>
  items.flatMap(({ figure }) => (figure && "paths" in figure ? figure.paths : []));

interface GenerationCall {
  system: string;
  prompt: string;
  parse: (raw: unknown) => { questions: GeneratedQuestion[] };
}

/** The prompt and parser of a generation call of one type. */
function generationOf(type: BuiltQuestionType, params: GenerateMcParams): GenerationCall {
  return matchType<TypeTag, GenerationCall>(tag(type), {
    multiple_choice: () => ({
      ...buildGenerateMcPrompt(params),
      parse: parseMultipleChoiceBatch,
    }),
    short_answer: () => ({
      ...buildGenerateShortAnswerPrompt(params),
      parse: (raw) => ({
        questions: withVariant(parseShortAnswerBatch(raw), params.variant),
      }),
    }),
    complex_choice: () => ({
      ...buildGenerateComplexChoicePrompt(params),
      parse: (raw) => ({
        questions: withComplexVariant(parseComplexChoiceBatch(raw), params.variant),
      }),
    }),
    essay: () => ({ ...buildGenerateEssayPrompt(params), parse: parseEssayBatch }),
    matching: () => ({
      ...buildGenerateMatchingPrompt(params),
      parse: parseMatchingBatch,
    }),
    two_tier: () => ({
      ...buildGenerateTwoTierPrompt(params),
      parse: parseTwoTierBatch,
    }),
  });
}

export async function generateBatchOf(
  type: BuiltQuestionType,
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions = {},
): Promise<{
  provider: string;
  model: string;
  value: {
    questions: GeneratedQuestion[];
    stimulus?: GeneratedStimulus;
    /** Schema paths of figures the model sent that could not be read. */
    unreadable?: string[];
  };
}> {
  const call = generationOf(type, params);
  const set = params.stimulusSet === true;
  const { system, prompt } = set
    ? withStimulusSetRules(call, params.figures === true)
    : call;
  const result = await gateway.generate<{
    questions: GeneratedQuestion[];
    stimulus?: GeneratedStimulus;
  }>({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: (raw) => {
      const read = commaDecimals(raw);
      return set ? parseStimulusSet(read, call.parse) : call.parse(read);
    },
  });
  const { stimulus } = result.value;
  // A set's figure belongs to its stimulus; a figure the teacher did not ask for is dropped.
  const own = params.figures === true && !set;
  const unreadable = params.figures
    ? unreadableIn(set ? (stimulus ? [stimulus] : []) : result.value.questions)
    : [];
  return {
    ...result,
    value: {
      questions: result.value.questions.map(own ? withoutUnusableFigure : withoutFigure),
      ...(stimulus
        ? { stimulus: params.figures ? stimulus : withoutFigure(stimulus) }
        : {}),
      unreadable,
    },
  };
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
  const scene = params.pictures ? `+${SCENE_WORDS_VERSION}` : "";
  const withFigures = `${withFigureRules(version, params.figures)}${scene}`;
  return params.stimulusSet
    ? `${withFigures}+${STIMULUS_SET_PROMPT_VERSION}`
    : withFigures;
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
  const { parse, ...call } = regenerationCall(type, input);
  return { ...call, parse: (raw) => parse(commaDecimals(raw)) };
}

function regenerationCall(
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
    parse: (raw) => ({
      questions: regeneration
        .parse(raw)
        .questions.map(figures ? withoutUnusableFigure : withoutFigure),
    }),
  };
}
