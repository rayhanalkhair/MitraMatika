import { z } from "zod";
import { figureField } from "./figure-field";
import { sceneField } from "./scene-field";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import { claimSchema, metadataSchema, citationsSchema } from "./mc-schema";
import { MAX_VALUE_LENGTH } from "./quantity";

const markdown = () => z.string().min(1).transform(normalizeAiText);

const unit = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() !== "" && value.length <= 40
      ? value
      : undefined,
  z.string().trim().optional(),
);

export const essayQuestionSchema = z.object({
  stem_md: markdown(),
  // The model answer, and the final result it ends in (D-010).
  answer: z.object({
    display_md: markdown(),
    machine: z.string().min(1).max(MAX_VALUE_LENGTH),
    unit,
  }),
  // What the teacher looks for. The count is judged per question by the structural checks, so one
  // wrong list does not refuse the whole batch.
  key_points: z.array(markdown()),
  explanation_md: markdown(),
  steps: z.array(markdown()).min(1),
  // A choice claim has nothing to check without options, a statement claim without statements.
  verification_claims: z
    .array(claimSchema)
    .min(1)
    .transform((claims) =>
      claims.filter(
        (claim): boolean =>
          claim.type !== "choice_matches_answer" && claim.type !== "statement_truth",
      ),
    ),
  metadata: metadataSchema,
  citations: citationsSchema,
  figure: figureField,
  scene_words: sceneField,
});

export const essayBatchSchema = z.object({
  questions: z.array(essayQuestionSchema).min(1).max(10),
});

export type EssayQuestion = z.infer<typeof essayQuestionSchema>;
export type EssayBatch = z.infer<typeof essayBatchSchema>;
