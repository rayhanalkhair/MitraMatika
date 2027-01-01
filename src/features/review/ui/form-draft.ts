// The content of an unsaved question form as it is kept in sessionStorage.
import { z } from "zod";
import { answerRulesValueSchema } from "@/components/forms/answer-rules-form";
import { COGNITIVE_LEVELS, COMPLEX_VARIANTS } from "@/lib/question-types";

export function draftContent<Label extends z.ZodType>(label: Label) {
  return {
    type: z
      .enum(["short_answer", "complex_choice", "essay", "matching", "two_tier"])
      .optional(),
    keyPoints: z.string().optional(),
    reasonOptions: z.array(z.object({ label, textMd: z.string() })).optional(),
    reasonLabel: label.optional(),
    accepted: z.string().optional(),
    unit: z.string().optional(),
    // A rule that cannot be read must not cost the teacher the rest of the draft.
    answerRules: answerRulesValueSchema.optional().catch(undefined),
    variant: z.enum(COMPLEX_VARIANTS).optional(),
    statements: z
      .array(z.object({ textMd: z.string(), correct: z.boolean() }))
      .optional(),
    premises: z.array(z.object({ textMd: z.string(), response: z.string() })).optional(),
    responses: z.array(z.object({ textMd: z.string() })).optional(),
    stemMd: z.string(),
    options: z.array(z.object({ label, textMd: z.string() })),
    correctLabel: label,
    answerDisplayMd: z.string(),
    explanationMd: z.string(),
    steps: z.array(z.object({ textMd: z.string() })),
    level: z.enum(["", ...COGNITIVE_LEVELS]).optional(),
    figure: z
      .object({
        values: z.array(z.union([z.string(), z.boolean()])),
        removed: z.boolean(),
      })
      .optional(),
  };
}
