// The stored values of questions.type and questions.cognitive_level, shared by the table checks
// and by @/features/question-types (which holds what each built type does).

export const QUESTION_TYPES = [
  "multiple_choice",
  "short_answer",
  "complex_choice",
  "essay",
  "matching",
  "two_tier",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** The option letters of a multiple-choice question. */
export const OPTION_LABELS = ["A", "B", "C", "D"] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

export const COGNITIVE_LEVELS = ["lots", "mots", "hots"] as const;
export type CognitiveLevel = (typeof COGNITIVE_LEVELS)[number];
