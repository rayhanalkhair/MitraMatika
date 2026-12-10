// One generation call for whichever type a batch asks for: its prompt, its parser, its version.
import type { createGateway } from "@/lib/ai";
import {
  shortAnswerBatchSchema,
  type BuiltQuestionType,
  type GeneratedQuestion,
  type ShortAnswerBatch,
} from "@/features/question-types";
import { matchType } from "@/lib/match-type";
import {
  generateMultipleChoiceBatch,
  effectiveDataClass,
  type GenerateMcOptions,
} from "./generate-mc";
import { findInvalidMathSpans } from "./katex-check";
import {
  buildGenerateShortAnswerPrompt,
  HITUNGAN_VARIANT,
  shortAnswerPromptVersion,
} from "./prompts/blocks/short-answer";
import { promptVersionOf, type GenerateMcParams } from "./prompts/generate-mc.id";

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
  // The variant is the teacher's choice, not the model's.
  const hitungan = params.variant === HITUNGAN_VARIANT;
  return {
    ...result,
    value: {
      questions: result.value.questions.map((question) => ({ ...question, hitungan })),
    },
  };
}

export function generateBatchOf(
  type: BuiltQuestionType,
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions = {},
): Promise<{
  provider: string;
  model: string;
  value: { questions: GeneratedQuestion[] };
}> {
  return matchType<
    TypeTag,
    Promise<{
      provider: string;
      model: string;
      value: { questions: GeneratedQuestion[] };
    }>
  >(tag(type), {
    multiple_choice: () => generateMultipleChoiceBatch(gateway, params, options),
    short_answer: () => generateShortAnswerBatch(gateway, params, options),
  });
}

/** The version a generation prompt of this type is recorded under. */
export function generationPromptVersion(
  type: BuiltQuestionType,
  params: GenerateMcParams,
): string {
  return matchType<TypeTag, string>(tag(type), {
    multiple_choice: () => promptVersionOf(params),
    short_answer: () => shortAnswerPromptVersion(params),
  });
}
