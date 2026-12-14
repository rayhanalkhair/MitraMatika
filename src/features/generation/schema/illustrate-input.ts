import { z } from "zod";

export const ILLUSTRATE_JOB_TYPE = "illustrate_question";

export const illustratePayloadSchema = z.object({
  questionId: z.uuid(),
  // The version the picture is for: a question edited meanwhile gets none.
  versionId: z.uuid(),
  // `request`: asked for with the whole generation request. `teacher`: from the card menu.
  origin: z.enum(["request", "teacher"]),
  // Draws over the picture the version has.
  replace: z.boolean().optional(),
});

export type IllustratePayload = z.infer<typeof illustratePayloadSchema>;
