"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import { AUDIT_QUESTION_EDITED } from "@/features/generation";
import { getDb } from "@/lib/db/runtime";
import { audit } from "@/lib/events";
import { logger } from "@/lib/logger";
import { editFormSchemaFor } from "../schema/edit-input";
import { editQuestion } from "../service/edit-question";
import { invalidFields, safeErrorSummary, toFormPath } from "./form-errors";
import { startCheck } from "./start-check";

// The wire shape the editor reads: flat fields on success, a `reason` on failure.
export type EditQuestionResult =
  | { ok: true; versionId: string; status: string }
  | {
      ok: false;
      reason:
        | "signed_out"
        | "not_found"
        | "stale"
        | "trashed"
        | "not_ready"
        | "regenerating"
        | "invalid_note"
        | "generic";
    }
  | { ok: false; reason: "findings"; findings: string[] }
  | { ok: false; reason: "invalid" | "invalid_math"; fields: string[] };

const requestSchema = z.object({
  questionId: z.uuid(),
  expectedRowVersion: z.number().int().min(1),
  content: z.unknown(),
  // Left out: the figure stays. null: it is removed.
  figure: z.unknown().optional(),
  // Which form rules to parse by; the service checks that the question really is one.
  own: z.boolean().optional(),
  note: z.string().max(2_000).optional(),
});

export async function editQuestionAction(raw: unknown): Promise<EditQuestionResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };

  const request = requestSchema.safeParse(raw);
  if (!request.success) return { ok: false, reason: "generic" };
  const content = editFormSchemaFor(request.data.content, request.data.own).safeParse(
    request.data.content,
  );
  // No field to mark (not even an object): nothing the teacher can fix on the form.
  if (!content.success) {
    const fields = invalidFields(content.error);
    return fields.length > 0
      ? { ok: false, reason: "invalid", fields }
      : { ok: false, reason: "generic" };
  }
  let figure: FigureSpec | null | undefined;
  if (request.data.figure === null) figure = null;
  else if (request.data.figure !== undefined) {
    const read = parseFigure(request.data.figure);
    if (!read.ok) return { ok: false, reason: "invalid", fields: ["figure"] };
    figure = read.spec;
  }
  // The owner is the signed-in teacher, never anything the client sent. The service connection
  // writes (the `authenticated` role may not insert versions); every statement names owner_id.
  const ownerId = authorization.data.userId;
  const { questionId } = request.data;

  try {
    const result = await editQuestion(getDb(), {
      ownerId,
      questionId,
      expectedRowVersion: request.data.expectedRowVersion,
      content: content.data,
      figure,
      note: request.data.note,
      now: new Date(),
    });
    if (!result.ok) {
      const failure = result.error;
      if (failure.code === "required") {
        return { ok: false, reason: "invalid", fields: failure.fields };
      }
      if (failure.code === "findings") {
        return { ok: false, reason: "findings", findings: failure.findings };
      }
      if (failure.code === "invalidNote") return { ok: false, reason: "invalid_note" };
      if (failure.code === "invalid") {
        const rows = (request.data.content as { steps?: unknown } | null)?.steps;
        return {
          ok: false,
          reason: "invalid_math",
          fields: failure.fields.map((path) => toFormPath(path, rows)),
        };
      }
      return {
        ok: false,
        reason:
          failure.code === "notFound"
            ? "not_found"
            : failure.code === "notReady"
              ? "not_ready"
              : failure.code,
      };
    }

    // Ids and the enumerated status only: never the question text.
    await audit({
      ownerId,
      action: AUDIT_QUESTION_EDITED,
      entityType: "question",
      entityId: questionId,
      metadata: { status: result.data.status },
    });
    revalidatePath(`/question-bank/${questionId}`);
    revalidatePath("/question-bank");
    if (request.data.own) startCheck();
    return { ok: true, versionId: result.data.versionId, status: result.data.status };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not save the edit",
    );
    return { ok: false, reason: "generic" };
  }
}
