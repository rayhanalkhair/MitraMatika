"use server";

import { authorizeAction } from "@/features/auth";
import { materialSelectionSchema } from "@/features/generation/schema/material-selection";
import {
  findMaterialTopic,
  type MaterialTopic,
} from "@/features/generation/service/material-topic";
import type { AnyDb } from "@/features/generation/service/persist";
import { runAsUser } from "@/lib/db/client";
import { safeErrorSummary } from "@/lib/db/error-summary";
import { getDb } from "@/lib/db/runtime";
import { parseGrade } from "@/lib/grades";
import { logger } from "@/lib/logger";

export type MaterialTopicResult =
  | { ok: true; topic: MaterialTopic }
  | { ok: false; reason: "none" | "signed_out" | "invalid" | "generic" };

/** The topic of a grade a "Dari materi" selection is about, for the form to fill in. */
export async function findMaterialTopicAction(
  raw: unknown,
  rawGrade: unknown,
): Promise<MaterialTopicResult> {
  const authorization = await authorizeAction();
  if (!authorization.ok) return { ok: false, reason: "signed_out" };

  const parsed = materialSelectionSchema.safeParse(raw);
  const grade = parseGrade(rawGrade);
  if (!parsed.success || grade === null) return { ok: false, reason: "invalid" };
  const ownerId = authorization.data.userId;

  try {
    // Under RLS (runAsUser), never the service connection.
    const topic = await runAsUser(getDb(), ownerId, (tx) =>
      findMaterialTopic(tx as unknown as AnyDb, {
        ownerId,
        selection: parsed.data,
        grade,
      }),
    );
    return topic ? { ok: true, topic } : { ok: false, reason: "none" };
  } catch (error) {
    logger.error(
      { module: "generation", err: safeErrorSummary(error) },
      "generation: could not find a topic for the material",
    );
    return { ok: false, reason: "generic" };
  }
}
