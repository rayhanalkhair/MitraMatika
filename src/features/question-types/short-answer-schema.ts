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

export const shortAnswerQuestionSchema = z.object({
  stem_md: markdown(),
  // Set by the pipeline from the request's variant, never taken from the model.
  hitungan: z.boolean().optional().catch(undefined),
  answer: z.object({
    display_md: markdown(),
    machine: z.string().min(1).max(MAX_VALUE_LENGTH),
    unit,
  }),
  // Other plain-text ways to write the same value that a teacher should accept.
  // A form that is empty or too long is dropped, never a reason to refuse the question.
  accepted: z
    .array(z.string().trim().min(1).max(100).catch(""))
    .catch([])
    .transform((forms) => forms.filter((form) => form !== "").slice(0, 6)),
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

export const shortAnswerBatchSchema = z.object({
  questions: z.array(shortAnswerQuestionSchema).min(1).max(10),
});

export type ShortAnswerQuestion = z.infer<typeof shortAnswerQuestionSchema>;
export type ShortAnswerBatch = z.infer<typeof shortAnswerBatchSchema>;
