// The URL of the assessment list. A param that does not parse is dropped, so a hand-edited link
// still opens.
import { z } from "zod";
import { ASSESSMENT_GRADES, ASSESSMENT_KINDS } from "./assessment";

export const ASSESSMENT_PAGE_SIZE = 10;
export const ASSESSMENT_STATUSES = ["draft", "approved"] as const;

const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);
const param = <T extends z.ZodType>(schema: T) =>
  z.preprocess(first, schema.optional().catch(undefined));

export const assessmentQuerySchema = z.object({
  q: param(
    z
      .string()
      .transform((value) => value.trim().slice(0, 100).trim())
      .pipe(z.string().min(1)),
  ),
  kind: param(z.enum(ASSESSMENT_KINDS)),
  grade: param(z.coerce.number().pipe(z.literal(ASSESSMENT_GRADES))),
  status: param(z.enum(ASSESSMENT_STATUSES)),
  page: z.preprocess(first, z.coerce.number().int().min(1).catch(1)),
});

export type AssessmentQuery = z.infer<typeof assessmentQuerySchema>;
