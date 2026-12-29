import { z } from "zod";
import { figureField } from "./figure-field";
import { sceneField } from "./scene-field";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import { citationsSchema, metadataSchema } from "./mc-schema";

const markdown = () => z.string().min(1).transform(normalizeAiText);

const computation = z.string().trim().min(1).max(200);

// The computation behind a pair. One that cannot be read is dropped, not repaired: the pair is
// then left to the second solve.
const check = z
  .object({
    expression: computation,
    value: computation,
    variables: z
      .preprocess(
        (list) => (Array.isArray(list) && list.length === 0 ? undefined : list),
        z.array(z.string().min(1).max(10)).max(4).optional(),
      )
      .optional(),
  })
  .optional()
  .catch(undefined);

const pair = z.object({ premise_md: markdown(), response_md: markdown(), check });

// The counts are judged by the structural checks: a count refused here would fail the whole batch.
const modelQuestion = z.object({
  stem_md: markdown(),
  pairs: z.array(pair).min(1).max(8),
  extras: z.array(markdown()).max(4),
  explanation_md: markdown(),
  steps: z.array(markdown()).min(1),
  metadata: metadataSchema,
  citations: citationsSchema,
  figure: figureField,
  scene_words: sceneField,
});

/**
 * The model writes pairs and the responses left over, so its pairing is one-to-one by construction.
 * Read as two lists with each premise naming its response, which is what a teacher edits.
 */
export const matchingQuestionSchema = modelQuestion.transform(
  ({ pairs, extras, ...question }) => ({
    ...question,
    premises: pairs.map((p, index) => ({
      text_md: p.premise_md,
      response: index,
      check: p.check,
    })),
    responses: [...pairs.map((p) => p.response_md), ...extras],
  }),
);

export const matchingBatchSchema = z.object({
  questions: z.array(matchingQuestionSchema).min(1).max(10),
});

export type MatchingQuestion = z.output<typeof matchingQuestionSchema>;
export type MatchingBatch = z.infer<typeof matchingBatchSchema>;
