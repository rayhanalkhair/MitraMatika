"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import { getDb } from "@/lib/db/runtime";
import { logger } from "@/lib/logger";
import { recheckOwnQuestion, type QueueResult } from "../service/own-check";
import { safeErrorSummary } from "./form-errors";
import { startCheck } from "./start-check";

export type RecheckResult =
  { ok: true; queued: QueueResult } | { ok: false; reason: "signed_out" | "generic" };

export async function recheckOwnQuestionAction(raw: unknown): Promise<RecheckResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  const request = z.object({ questionId: z.uuid() }).safeParse(raw);
  if (!request.success) return { ok: false, reason: "generic" };
  const { questionId } = request.data;
  try {
    const queued = await recheckOwnQuestion(getDb(), {
      ownerId: authorization.data.userId,
      questionId,
      now: new Date(),
    });
    if (queued === "queued") startCheck();
    revalidatePath(`/question-bank/${questionId}`);
    return { ok: true, queued };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not queue the check",
    );
    return { ok: false, reason: "generic" };
  }
}
