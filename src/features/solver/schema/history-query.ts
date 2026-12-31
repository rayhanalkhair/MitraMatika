// The URL of the history page. A param that does not parse is dropped, so a hand-edited link
// still opens.
import { z } from "zod";

export const HISTORY_PAGE_SIZE = 20;
export const HISTORY_STATUSES = [
  "reading",
  "confirm",
  "solving",
  "solved",
  "failed",
] as const;
export const HISTORY_KINDS = ["text", "photo"] as const;

const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);
const param = <T extends z.ZodType>(schema: T) =>
  z.preprocess(first, schema.optional().catch(undefined));

// A real calendar date: "2026-02-31" is dropped.
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

export const historyQuerySchema = z.object({
  q: param(
    z
      .string()
      .transform((value) => value.trim().slice(0, 100).trim())
      .pipe(z.string().min(1)),
  ),
  status: param(z.enum(HISTORY_STATUSES)),
  kind: param(z.enum(HISTORY_KINDS)),
  from: param(day),
  to: param(day),
  page: z.preprocess(first, z.coerce.number().int().min(1).catch(1)),
});

export type HistoryQuery = z.infer<typeof historyQuerySchema>;
