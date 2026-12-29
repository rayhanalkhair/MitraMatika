import { z } from "zod";
import type { DecisionAction } from "../service/decision";

// The note limit here is a coarse bound before trimming; decideQuestion enforces 10 to 500.
const decisionInputSchema = z.object({
  questionId: z.uuid(),
  versionId: z.uuid(),
  rowVersion: z.number().int().min(1),
  action: z.enum(["approve", "reject", "reset"]),
  overrideNote: z.string().max(2000).optional(),
});

export interface DecisionInput {
  questionId: string;
  versionId: string;
  rowVersion: number;
  action: DecisionAction;
  overrideNote?: string;
}

// At most one request's questions (20) per batch call.
export const BATCH_DECISION_MAX = 20;

const batchDecisionInputSchema = z.object({
  items: z
    .array(
      z.object({
        questionId: z.uuid(),
        versionId: z.uuid(),
        rowVersion: z.number().int().min(1),
      }),
    )
    .min(1)
    .max(BATCH_DECISION_MAX),
  // "Setujui semua yang lolos" and its undo; no reject, no override note.
  action: z.enum(["approve", "reset"]),
});

export type BatchDecisionInput = z.infer<typeof batchDecisionInputSchema>;

export function parseBatchDecisionInput(
  raw: unknown,
): { ok: true; value: BatchDecisionInput } | { ok: false } {
  const parsed = batchDecisionInputSchema.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
}

export function parseDecisionInput(
  raw: unknown,
): { ok: true; value: DecisionInput } | { ok: false } {
  const parsed = decisionInputSchema.safeParse(raw);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false };
}
