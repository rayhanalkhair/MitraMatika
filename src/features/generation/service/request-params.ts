import { z } from "zod";
import { GRADES } from "@/lib/grades";
import { ENABLED_QUESTION_TYPES, isCompositionRowSize } from "@/lib/question-types";
import { DEFAULT_LEVEL_MIX, GENERATION_STYLES, levelMixSchema } from "../schema/quality";

// The shape createGenerationRequest writes into generation_requests.params. The handler re-validates
// it because the row could have been written by an older version or by hand.
const shared = {
  grade: z.literal(GRADES),
  topicId: z.guid(),
  topicStableKey: z.string().min(1),
  topicTitle: z.string().min(1),
  curriculumVersionId: z.guid(),
  quantity: z.number().int().min(1).max(20),
  difficulty: z.enum(["mudah", "sedang", "sulit"]),
};

const compositionRow = z
  .object({
    type: z.enum(ENABLED_QUESTION_TYPES),
    variant: z.string().min(1).optional(),
    count: z.number().int().min(1),
    stimulusSet: z.boolean().optional(),
  })
  .refine((row) => isCompositionRowSize(row));

const paramsV2 = z
  .object({
    ...shared,
    version: z.literal(2),
    style: z.enum(GENERATION_STYLES),
    figures: z.enum(["auto", "off"]),
    levels: levelMixSchema,
    composition: z.array(compositionRow).min(1),
    // A decorative picture per question with a story (D-053); absent means none.
    pictures: z.boolean().optional(),
  })
  .refine(
    (params) =>
      params.composition.reduce((sum, row) => sum + row.count, 0) === params.quantity,
  );

// Rows written before v2: multiple choice only. They read as v2 with the defaults.
const paramsV1 = z
  .object({
    ...shared,
    version: z.undefined().optional(),
    type: z.literal("multiple_choice"),
  })
  .transform(({ type, ...rest }): z.infer<typeof paramsV2> => ({
    ...rest,
    version: 2,
    style: "kontekstual",
    figures: "off",
    levels: DEFAULT_LEVEL_MIX,
    composition: [{ type, count: rest.quantity }],
  }));

export const generationParamsSchema = z.union([paramsV2, paramsV1]);

export type GenerationParams = z.infer<typeof generationParamsSchema>;
