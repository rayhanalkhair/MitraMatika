import type { AiUsage, createGateway } from "@/lib/ai";
import { logger } from "@/lib/logger";
import { findInvalidMathSpans } from "./katex-check";
import { buildGenerateMcPrompt, type GenerateMcParams } from "./prompts/generate-mc.id";
import {
  multipleChoiceBatchSchema,
  type MultipleChoiceBatch,
} from "@/features/question-types";

export type { GenerateMcParams } from "./prompts/generate-mc.id";

function collectMathFields(batch: MultipleChoiceBatch): string[] {
  const fields: string[] = [];
  for (const question of batch.questions) {
    fields.push(question.stem_md, question.explanation_md, question.answer.display_md);
    for (const option of question.options) fields.push(option.text_md);
    for (const step of question.steps) fields.push(step);
  }
  return fields;
}

export interface GenerateMcOptions {
  maxOutputTokens?: number;
  onUsage?: (usage: AiUsage) => void;
}

// The batch shape plus parseable math in every displayed field; the gateway repairs once on a throw.
export function parseMultipleChoiceBatch(raw: unknown): MultipleChoiceBatch {
  const batch = multipleChoiceBatchSchema.parse(raw);
  // A note with unreadable math is dropped, not repaired: only its question then fails the
  // mistake-note check.
  for (const option of batch.questions.flatMap((question) => question.options)) {
    if (findInvalidMathSpans(option.mistake_md ?? "").length > 0)
      delete option.mistake_md;
  }
  const invalidSpans = collectMathFields(batch).flatMap((text) =>
    findInvalidMathSpans(text),
  );
  if (invalidSpans.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalidSpans.join(", ")}`,
    );
  }
  return batch;
}

const CLASS_RANK = { C0: 0, C1: 1, C2: 2, C3: 3 } as const;

// The gateway routes by the class the caller declares and cannot see what is inside the prompt.
// A prompt that carries the teacher's material is C2 whatever the caller said (the same rule the
// gateway applies to images), so a future caller that forgets to label it cannot send material to
// a route that is not allowed to receive it. A higher class is never lowered.
export function effectiveDataClass(
  params: GenerateMcParams,
): GenerateMcParams["dataClass"] {
  const carriesMaterial = (params.passages?.length ?? 0) > 0;
  if (!carriesMaterial || CLASS_RANK[params.dataClass] >= CLASS_RANK.C2) {
    return params.dataClass;
  }
  logger.warn(
    { module: "ai", declared: params.dataClass },
    "ai: a prompt with the teacher's material was declared below C2, routed as C2",
  );
  return "C2";
}

export async function generateMultipleChoiceBatch(
  gateway: ReturnType<typeof createGateway>,
  params: GenerateMcParams,
  options: GenerateMcOptions = {},
) {
  const { system, prompt } = buildGenerateMcPrompt(params);

  return gateway.generate({
    task: "generate_questions",
    dataClass: effectiveDataClass(params),
    system,
    prompt,
    maxOutputTokens: options.maxOutputTokens,
    onUsage: options.onUsage,
    parse: parseMultipleChoiceBatch,
  });
}
