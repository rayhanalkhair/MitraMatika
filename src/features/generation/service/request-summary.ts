import { HITUNGAN_VARIANT } from "@/lib/question-types";
import type { AnswerRows } from "@/lib/navigation/generate-href";
import { DIFFICULTIES } from "../schema/request-input";

export interface RequestSummary {
  // The curriculum topic's stable key, when stored (links back to Buat Soal use it).
  topicKey?: string;
  topicTitle: string;
  quantity: number;
  difficulty: (typeof DIFFICULTIES)[number];
  // The isian singkat rows of a mixed request; absent when all are multiple choice.
  rows?: AnswerRows;
}

function answerRows(composition: unknown): AnswerRows | undefined {
  const rows = { shortAnswer: 0, hitungan: 0 };
  for (const row of Array.isArray(composition) ? composition : []) {
    const { type, variant, count } = (row ?? {}) as Record<string, unknown>;
    if (type !== "short_answer" || typeof count !== "number") continue;
    rows[variant === HITUNGAN_VARIANT ? "hitungan" : "shortAnswer"] += count;
  }
  return rows.shortAnswer + rows.hitungan > 0 ? rows : undefined;
}

// Reads the display fields out of the stored request params, defensively: the params are jsonb.
export function parseRequestSummary(params: unknown): RequestSummary | null {
  if (typeof params !== "object" || params === null) return null;
  const record = params as Record<string, unknown>;
  const { topicStableKey, topicTitle, quantity, difficulty } = record;
  if (typeof topicTitle !== "string" || topicTitle === "") return null;
  if (
    typeof quantity !== "number" ||
    !Number.isInteger(quantity) ||
    quantity < 1 ||
    quantity > 20
  ) {
    return null;
  }
  if (!DIFFICULTIES.includes(difficulty as RequestSummary["difficulty"])) return null;
  const rows = answerRows(record.composition);
  return {
    ...(rows ? { rows } : {}),
    ...(typeof topicStableKey === "string" && topicStableKey !== ""
      ? { topicKey: topicStableKey }
      : {}),
    topicTitle,
    quantity,
    difficulty: difficulty as RequestSummary["difficulty"],
  };
}
