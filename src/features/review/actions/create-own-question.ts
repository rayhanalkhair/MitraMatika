"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorizeAction } from "@/features/auth";
import { AUDIT_QUESTION_CREATED } from "@/features/generation";
import { getDb } from "@/lib/db/runtime";
import { audit } from "@/lib/events";
import { GRADES } from "@/lib/grades";
import { logger } from "@/lib/logger";
import { editFormSchemaFor } from "../schema/edit-input";
import { createOwnQuestion } from "../service/create-own-question";
import { queueOwnCheck } from "../service/own-check";
import { invalidFields, safeErrorSummary, toFormPath } from "./form-errors";
import { startCheck } from "./start-check";

export type CreateOwnQuestionResult =
  | { ok: true; questionId: string }
  | { ok: false; reason: "signed_out" | "topic" | "invalid_note" | "generic" }
  | { ok: false; reason: "daily_limit"; limit: number }
  | { ok: false; reason: "findings"; findings: string[] }
  | { ok: false; reason: "invalid" | "invalid_math"; fields: string[] };

const requestSchema = z.object({
  questionId: z.uuid(),
  grade: z.literal(GRADES),
  topicId: z.uuid(),
  difficulty: z.enum(["mudah", "sedang", "sulit"]),
  content: z.unknown(),
  note: z.string().max(2_000).optional(),
});

export async function createOwnQuestionAction(
  raw: unknown,
): Promise<CreateOwnQuestionResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };

  const request = requestSchema.safeParse(raw);
  if (!request.success) {
    const topic = request.error.issues.some((issue) => issue.path[0] === "topicId");
    return { ok: false, reason: topic ? "topic" : "generic" };
  }
  const content = editFormSchemaFor(request.data.content, true).safeParse(
    request.data.content,
  );
  if (!content.success) {
    const fields = invalidFields(content.error);
    return fields.length > 0
      ? { ok: false, reason: "invalid", fields }
      : { ok: false, reason: "generic" };
  }
  const ownerId = authorization.data.userId;

  try {
    const result = await createOwnQuestion(getDb(), {
      ...request.data,
      ownerId,
      content: content.data,
      now: new Date(),
      afterSave: async (tx, saved) => {
        await queueOwnCheck(tx, { ...saved, now: new Date() });
      },
    });
    if (!result.ok) {
      const failure = result.error;
      switch (failure.code) {
        case "invalid": {
          const rows = (request.data.content as { steps?: unknown } | null)?.steps;
          return {
            ok: false,
            reason: "invalid_math",
            fields: failure.fields.map((path) => toFormPath(path, rows)),
          };
        }
        case "findings":
          return { ok: false, reason: "findings", findings: failure.findings };
        case "dailyLimit":
          return { ok: false, reason: "daily_limit", limit: failure.limit };
        case "invalidNote":
          return { ok: false, reason: "invalid_note" };
        case "topic":
          return { ok: false, reason: "topic" };
        case "conflict":
          return { ok: false, reason: "generic" };
      }
    }

    if (result.data.repeated) return { ok: true, questionId: result.data.questionId };
    // Ids and the enumerated status only: never the question text.
    await audit({
      ownerId,
      action: AUDIT_QUESTION_CREATED,
      entityType: "question",
      entityId: result.data.questionId,
      metadata: { status: result.data.status },
    });
    revalidatePath("/question-bank");
    startCheck();
    return { ok: true, questionId: result.data.questionId };
  } catch (error) {
    logger.error(
      { module: "review", err: safeErrorSummary(error) },
      "review: could not save the question",
    );
    return { ok: false, reason: "generic" };
  }
}
