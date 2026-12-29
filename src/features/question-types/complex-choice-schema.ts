import { z } from "zod";
import { figureField } from "./figure-field";
import { sceneField } from "./scene-field";
import { STATEMENT_RELATIONS } from "@/features/verification";
import { COMPLEX_VARIANTS } from "@/lib/question-types";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import { citationsSchema, metadataSchema } from "./mc-schema";

const markdown = () => z.string().min(1).transform(normalizeAiText);

// Never refused here (one missing note would fail the whole batch); the structural checks judge it.
const mistakeNote = z.preprocess(
  (value) => (typeof value === "string" && value.trim() !== "" ? value : undefined),
  markdown().optional(),
);

const computation = z.string().trim().min(1).max(200);

// The computation behind a statement. One that cannot be read is dropped, not repaired: the
// statement is then left to the second solve.
const check = z
  .object({
    expression: computation,
    value: computation,
    relation: z.enum(STATEMENT_RELATIONS).optional(),
    variables: z
      .preprocess(
        (list) => (Array.isArray(list) && list.length === 0 ? undefined : list),
        z.array(z.string().min(1).max(10)).max(4).optional(),
      )
      .optional(),
  })
  .optional()
  .catch(undefined);

const statement = z.object({
  text_md: markdown(),
  // The key of this statement (on multi_select: whether the option is to be chosen).
  correct: z.boolean(),
  mistake_md: mistakeNote.optional(),
  check,
});

export const complexChoiceQuestionSchema = z.object({
  stem_md: markdown(),
  // Set by the pipeline from the request's variant, never taken from the model.
  variant: z.enum(COMPLEX_VARIANTS).optional().catch(undefined),
  statements: z.array(statement).min(3).max(5),
  explanation_md: markdown(),
  steps: z.array(markdown()).min(1),
  metadata: metadataSchema,
  citations: citationsSchema,
  figure: figureField,
  scene_words: sceneField,
});

export const complexChoiceBatchSchema = z.object({
  questions: z.array(complexChoiceQuestionSchema).min(1).max(10),
});

export type ComplexChoiceQuestion = z.infer<typeof complexChoiceQuestionSchema>;
export type ComplexChoiceBatch = z.infer<typeof complexChoiceBatchSchema>;
export type ComplexStatement = ComplexChoiceQuestion["statements"][number];
