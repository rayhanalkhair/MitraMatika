"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import { AUDIT_QUESTION_EDITED } from "@/features/generation";
import { STIMULUS_BODY_MAX } from "@/features/question-types";
import { getDb } from "@/lib/db/runtime";
import { audit } from "@/lib/events";
import { logger } from "@/lib/logger";
import { MAX_SET_SIZE } from "@/lib/question-types";
import { editStimulus } from "../service/edit-stimulus";

export type EditStimulusResult =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "signed_out"
        | "not_found"
        | "stale"
        | "not_ready"
        | "regenerating"
        | "invalid"
        | "hourly_limit"
        | "generic";
    };

const requestSchema = z.object({
  stimulusId: z.uuid(),
  members: z
    .array(z.object({ questionId: z.uuid(), rowVersion: z.number().int().min(1) }))
    .min(1)
    .max(Math.max(...Object.values(MAX_SET_SIZE))),
  bodyMd: z.string().max(STIMULUS_BODY_MAX),
  // Left out: the figure stays. null: it is removed.
  figure: z.unknown().optional(),
});

export async function editStimulusAction(raw: unknown): Promise<EditStimulusResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };
  const request = requestSchema.safeParse(raw);
  if (!request.success) return { ok: false, reason: "invalid" };
  let figure: FigureSpec | null | undefined;
  if (request.data.figure === null) figure = null;
  else if (request.data.figure !== undefined) {
    const read = parseFigure(request.data.figure);
    if (!read.ok) return { ok: false, reason: "invalid" };
    figure = read.spec;
  }
  // The owner is the signed-in teacher, never anything the client sent.
  const ownerId = authorization.data.userId;
  const { stimulusId, members, bodyMd } = request.data;

  try {
    const result = await editStimulus(getDb(), {
      ownerId,
      stimulusId,
      members,
      bodyMd,
      figure,
      now: new Date(),
    });
    if (!result.ok) {
      const reasons = {
        notFound: "not_found",
        notReady: "not_ready",
        hourlyLimit: "hourly_limit",
        stale: "stale",
        regenerating: "regenerating",
        invalid: "invalid",
      } as const;
      return { ok: false, reason: reasons[result.error.code] };
    }
    // Ids only: never the text.
    for (const { questionId } of members) {
      await audit({
        ownerId,
        action: AUDIT_QUESTION_EDITED,
        entityType: "question",
        entityId: questionId,
        metadata: { stimulus: true },
      });
    }
    revalidatePath("/question-bank");
    return { ok: true };
  } catch (error) {
    // A database error message carries the parameters, which include the text.
    const code = (error as { code?: unknown } | null | undefined)?.code;
    logger.error(
      {
        module: "review",
        err: {
          name: error instanceof Error ? error.name : typeof error,
          code: typeof code === "string" ? code : null,
        },
      },
      "review: could not save the stimulus",
    );
    return { ok: false, reason: "generic" };
  }
}
