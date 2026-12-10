import type { BuiltQuestionType } from "@/features/question-types";

// Generation, verification and regeneration write and read pilihan ganda only. A new built type
// fails the type check here: wire persist, verify-persist, verify-batch, regenerate and
// generate-batch for it before listing it.
const PIPELINE_TYPES = {
  multiple_choice: "multiple_choice",
  short_answer: "multiple_choice",
} as const satisfies Record<BuiltQuestionType, "multiple_choice">;

/** The only stored type those steps may touch; a question of another type is left alone. */
export const PIPELINE_TYPE = PIPELINE_TYPES.multiple_choice;
