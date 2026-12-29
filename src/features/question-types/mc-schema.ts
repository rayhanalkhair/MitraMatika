import { z } from "zod";
import { figureField } from "./figure-field";
import { sceneField } from "./scene-field";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import { STATEMENT_RELATIONS } from "@/features/verification";
import { COGNITIVE_LEVELS } from "@/lib/question-types";

export const claimSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("numeric_eval"),
    expression: z.string().min(1),
    expected: z.string().min(1),
  }),
  z.object({
    type: z.literal("expression_equivalent"),
    a: z.string().min(1),
    b: z.string().min(1),
    variables: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    type: z.literal("equation_solution"),
    equation: z.string().min(1),
    variable: z.string().min(1),
    solutions: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    type: z.literal("choice_matches_answer"),
    options: z.array(z.string().min(1)).min(1),
    markedIndex: z.number().int().nonnegative(),
    answer: z.string().min(1),
  }),
  z.object({
    type: z.literal("statement_truth"),
    index: z.number().int().nonnegative(),
    truth: z.boolean(),
    expression: z.string().min(1).optional(),
    value: z.string().min(1).optional(),
    relation: z.enum(STATEMENT_RELATIONS).optional(),
    variables: z.array(z.string().min(1)).min(1).optional(),
  }),
]);

export const optionLabel = z.enum(["A", "B", "C", "D"]);

/** Displayed Markdown: a literal backslash-n the model wrote between formulas becomes a real line break. */
const markdown = () => z.string().min(1).transform(normalizeAiText);

// The typical mistake that leads to a wrong option (D-052). Never refused here (one missing note
// would fail the whole batch); the structural checks judge it per question.
const mistakeNote = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? value : undefined),
  markdown().optional(),
);

export const optionsSchema = z
  .array(
    z.object({
      label: optionLabel,
      text_md: markdown(),
      mistake_md: mistakeNote.optional(),
    }),
  )
  .length(4)
  .refine((options) => new Set(options.map((o) => o.label)).size === 4, {
    message: "Setiap label pilihan (A-D) harus muncul tepat satu kali.",
  });

export const metadataSchema = z.object({
  difficulty: z.enum(["mudah", "sedang", "sulit"]),
  // The thinking level the model says it wrote. A bad value is no value, never a refusal.
  level: z
    .preprocess(
      (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
      z.enum(COGNITIVE_LEVELS),
    )
    .optional()
    .catch(undefined),
  estimatedMinutes: z.number().positive().optional(),
  tags: z.array(z.string().min(1)).optional(),
});

// Material mode only: the passage ids the question is based on. Never refused here (one bad
// entry would fail the whole batch); validateCitations judges them per question, and an entry
// that is not a string becomes "" so it cannot pass.
export const citationsSchema = z
  .array(z.unknown())
  .transform((list) =>
    list
      .slice(0, 20)
      .map((entry) => (typeof entry === "string" ? entry.slice(0, 40) : "")),
  )
  .optional();

export const multipleChoiceQuestionSchema = z.object({
  stem_md: markdown(),
  options: optionsSchema,
  correctLabel: optionLabel,
  answer: z.object({
    display_md: markdown(),
    machine: z.string().min(1),
  }),
  explanation_md: markdown(),
  steps: z.array(markdown()).min(2),
  // A statement claim needs a statement list: a multiple-choice question has none.
  verification_claims: z
    .array(claimSchema)
    .min(1)
    .transform((claims) =>
      claims.filter((claim): boolean => claim.type !== "statement_truth"),
    ),
  metadata: metadataSchema,
  citations: citationsSchema,
  figure: figureField,
  scene_words: sceneField,
});

export const multipleChoiceBatchSchema = z.object({
  questions: z.array(multipleChoiceQuestionSchema).min(1).max(10),
});

export type Claim = z.infer<typeof claimSchema>;
export type MultipleChoiceQuestion = z.infer<typeof multipleChoiceQuestionSchema>;
export type MultipleChoiceBatch = z.infer<typeof multipleChoiceBatchSchema>;
