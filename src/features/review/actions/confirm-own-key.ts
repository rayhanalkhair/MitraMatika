"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";
import { logger } from "@/lib/logger";
import { confirmOwnKey, type ConfirmKeyResult } from "../service/own-check";
import { safeErrorSummary } from "./form-errors";

export type ConfirmKeyActionResult =
  | { ok: true }
  | { ok: false; reason: Exclude<ConfirmKeyResult, "saved"> | "signed_out" | "generic" };

const inputSchema = z.object({
  questionId: z.uuid(),
  versionId: z.uuid(),
  rowVersion: z.number().int(),
  note: z.string(),
});

export async function confirmOwnKeyAction(raw: unknown): Promise<ConfirmKeyActionResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  const request = inputSchema.safeParse(raw);
  if (!request.success) return { ok: false, reason: "generic" };
  const { userId } = authorization.data;
  try {
    const result = await runAsUser(getDb(), userId, (tx) =>
      confirmOwnKey(tx, { ...request.data, ownerId: userId, now: new Date() }),
    );
    if (result !== "saved") return { ok: false, reason: result };
    revalidatePath(`/question-bank/${request.data.questionId}`);
    return { ok: true };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not keep the key",
    );
    return { ok: false, reason: "generic" };
  }
}
