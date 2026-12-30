"use server";

import { authorizeAction } from "@/features/auth";
import { materialSelectionSchema } from "@/features/generation/schema/material-selection";
import {
  matchMaterialTopic,
  type MaterialTopic,
  type MaterialTopicMatch,
} from "@/features/generation/service/material-topic";
import type { AnyDb } from "@/features/generation/service/persist";
import { runAsUser } from "@/lib/db/client";
import { safeErrorSummary } from "@/lib/db/error-summary";
import { getDb } from "@/lib/db/runtime";
import { parseGrade } from "@/lib/grades";
import { logger } from "@/lib/logger";

export type MaterialTopicResult =
  | { ok: true; topic: MaterialTopic }
  | {
      ok: false;
      reason: "none";
      // The material's chapters are linked to a topic of another grade.
      elsewhere?: NonNullable<MaterialTopicMatch["elsewhere"]>;
    }
  | { ok: false; reason: "signed_out" | "invalid" | "generic" };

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
    const { topic, elsewhere } = await runAsUser(getDb(), ownerId, (tx) =>
      matchMaterialTopic(tx as unknown as AnyDb, {
        ownerId,
        selection: parsed.data,
        grade,
      }),
    );
    if (topic) return { ok: true, topic };
    return { ok: false, reason: "none", ...(elsewhere ? { elsewhere } : {}) };
  } catch (error) {
    logger.error(
      { module: "generation", err: safeErrorSummary(error) },
      "generation: could not find a topic for the material",
    );
    return { ok: false, reason: "generic" };
  }
}
