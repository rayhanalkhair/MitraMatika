import { builtQuestionType, type BuiltQuestionType } from "@/features/question-types";

// The types generation, verification and regeneration write and read. A new built type fails the
// type check here: wire generate-by-type, cross-check, persist and verify-persist for it first.
const PIPELINE = {
  multiple_choice: true,
  short_answer: true,
  complex_choice: true,
  essay: true,
  matching: true,
  two_tier: true,
} as const satisfies Record<BuiltQuestionType, true>;

/** The only stored types those steps may touch; a question of another type is left alone. */
export const PIPELINE_TYPES = Object.keys(PIPELINE) as BuiltQuestionType[];

/** The stored type as one the pipeline handles, or null. */
export const pipelineTypeOf = builtQuestionType;
