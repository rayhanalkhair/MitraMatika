// The URL of the trash page. A param that does not parse is dropped, so a hand-edited link still
// opens.
import { z } from "zod";

export const TRASH_PAGE_SIZE = 10;
export const TRASH_KINDS = [
  "question",
  "assessment",
  "template",
  "material",
  "folder",
  "solver_session",
] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];
export const TRASH_SORTS = ["newest", "soonest"] as const;

const first = (value: unknown): unknown => (Array.isArray(value) ? value[0] : value);
const param = <T extends z.ZodType>(schema: T) =>
  z.preprocess(first, schema.optional().catch(undefined));

export const trashQuerySchema = z.object({
  q: param(
    z
      .string()
      .transform((value) => value.trim().slice(0, 100).trim())
      .pipe(z.string().min(1)),
  ),
  kind: param(z.enum(TRASH_KINDS)),
  from: param(z.iso.date()),
  to: param(z.iso.date()),
  sort: z.preprocess(first, z.enum(TRASH_SORTS).catch("newest")),
  page: z.preprocess(first, z.coerce.number().int().min(1).catch(1)),
});

export type TrashQuery = z.infer<typeof trashQuerySchema>;
