"use server";

import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import {
  AUDIT_PICTURE_REMOVED,
  AUDIT_PICTURE_REQUESTED,
  removePicture,
  requestPicture,
  type PictureRefusal,
} from "@/features/generation";
import { getDb } from "@/lib/db/runtime";
import { audit } from "@/lib/events";
import { scheduleRun } from "@/lib/jobs/trigger";
import { logger } from "@/lib/logger";

export type AddPictureResult =
  | { ok: true; jobId: string }
  | { ok: false; reason: "limit"; limit: number }
  | {
      ok: false;
      reason: Exclude<PictureRefusal, object> | "signed_out" | "generic";
    };

export type RemovePictureResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "notFound"
        | "trashed"
        | "notReady"
        | "stale"
        | "noPicture"
        | "signed_out"
        | "generic";
    };

const addSchema = z.object({ questionId: z.uuid() });
const removeSchema = z.object({
  questionId: z.uuid(),
  expectedRowVersion: z.number().int().min(1),
});

// A database error message carries the SQL parameters: log the name and the Postgres code only.
function safeErrorSummary(error: unknown): { name: string; code: string | null } {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  return {
    name: error instanceof Error ? error.name : typeof error,
    code: typeof code === "string" ? code : null,
  };
}

// Each action checks the sign-in itself (the route guard test reads them one by one).
export async function addPictureAction(raw: unknown): Promise<AddPictureResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  return queuePicture(authorization.data.userId, raw, false);
}

/** Draws over the picture a question has; the service refuses one saved to the bank. */
export async function replacePictureAction(raw: unknown): Promise<AddPictureResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  return queuePicture(authorization.data.userId, raw, true);
}

async function queuePicture(
  ownerId: string,
  raw: unknown,
  replace: boolean,
): Promise<AddPictureResult> {
  const request = addSchema.safeParse(raw);
  if (!request.success) return { ok: false, reason: "generic" };
  const { questionId } = request.data;
  try {
    const result = await requestPicture(getDb(), {
      ownerId,
      questionId,
      replace,
      now: new Date(),
    });
    if (!result.ok) {
      return typeof result.error === "string"
        ? { ok: false, reason: result.error }
        : { ok: false, reason: "limit", limit: result.error.limit };
    }
    await audit({
      ownerId,
      action: AUDIT_PICTURE_REQUESTED,
      entityType: "question",
      entityId: questionId,
    });
    try {
      scheduleRun();
    } catch (error) {
      // Queued: the status poll or the daily run picks it up.
      logger.error(
        { module: "review", err: safeErrorSummary(error) },
        "review: could not schedule the runner",
      );
    }
    return { ok: true, jobId: result.data.jobId };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not queue the picture",
    );
    return { ok: false, reason: "generic" };
  }
}

export async function removePictureAction(raw: unknown): Promise<RemovePictureResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  const request = removeSchema.safeParse(raw);
  if (!request.success) return { ok: false, reason: "generic" };
  const ownerId = authorization.data.userId;
  const { questionId, expectedRowVersion } = request.data;
  try {
    const result = await removePicture(getDb(), {
      ownerId,
      questionId,
      expectedRowVersion,
      now: new Date(),
    });
    if (!result.ok) return { ok: false, reason: result.error };
    await audit({
      ownerId,
      action: AUDIT_PICTURE_REMOVED,
      entityType: "question",
      entityId: questionId,
    });
    return { ok: true };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not remove the picture",
    );
    return { ok: false, reason: "generic" };
  }
}
