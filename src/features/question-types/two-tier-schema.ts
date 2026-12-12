import { z } from "zod";
import { multipleChoiceQuestionSchema, optionLabel, optionsSchema } from "./mc-schema";

// The answer tier is a pilihan ganda question; the reason tier is four more options.
export const twoTierQuestionSchema = multipleChoiceQuestionSchema.extend({
  reason: z.object({ options: optionsSchema, correctLabel: optionLabel }),
});

export const twoTierBatchSchema = z.object({
  questions: z.array(twoTierQuestionSchema).min(1).max(10),
});

export type TwoTierQuestion = z.infer<typeof twoTierQuestionSchema>;
export type TwoTierBatch = z.infer<typeof twoTierBatchSchema>;
