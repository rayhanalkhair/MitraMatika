import "server-only";
import { eq } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import {
  answerRulesSchema,
  DEFAULT_ANSWER_RULES,
  parseAnswerRules,
  type AnswerRules,
} from "@/lib/answer-rules";
import { getDb } from "@/lib/db/runtime";
import { profiles } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";

export interface AnswerDefaultsUpdate {
  userId: string;
  rules: AnswerRules;
}

/**
 * The default rules of `userId`, the app's default when none can be read from the profile. Takes
 * the connection so a job can call it in its own transaction; filters by owner on any of them.
 */
export async function readAnswerDefaults<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(db: PgAsyncDatabase<TQueryResult, TRelations>, userId: string): Promise<AnswerRules> {
  const rows = await db
    .select({ answerDefaults: profiles.answerDefaults })
    .from(profiles)
    .where(eq(profiles.id, userId));
  return parseAnswerRules(rows.at(0)?.answerDefaults) ?? DEFAULT_ANSWER_RULES;
}

export async function updateAnswerDefaults<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  { userId, rules }: AnswerDefaultsUpdate,
): Promise<Result<void, "invalid" | "notFound">> {
  const parsed = answerRulesSchema.safeParse(rules);
  if (!parsed.success) return err("invalid");
  // Never an insert: a row made without its display name would keep ensureProfile from filling it.
  const updated = await db
    .update(profiles)
    .set({ answerDefaults: parsed.data, updatedAt: new Date() })
    .where(eq(profiles.id, userId))
    .returning({ id: profiles.id });
  return updated.length === 0 ? err("notFound") : ok();
}

/** readAnswerDefaults on the service connection; null when it cannot be read. */
export async function loadAnswerDefaults(userId: string): Promise<AnswerRules | null> {
  try {
    return await readAnswerDefaults(getDb(), userId);
  } catch (error) {
    logger.error(
      { module: "settings", operation: "loadAnswerDefaults", err: error },
      "settings: the answer defaults could not be read",
    );
    return null;
  }
}

/** updateAnswerDefaults on the service connection; any failure is "generic". */
export async function saveAnswerDefaults(
  update: AnswerDefaultsUpdate,
): Promise<Result<void, "generic">> {
  try {
    const result = await updateAnswerDefaults(getDb(), update);
    if (result.ok) return result;
    logger.warn(
      { module: "settings", operation: "saveAnswerDefaults", code: result.error },
      "settings: the answer defaults were not saved",
    );
    return err("generic");
  } catch (error) {
    logger.error(
      { module: "settings", operation: "saveAnswerDefaults", err: error },
      "settings: the answer defaults could not be saved",
    );
    return err("generic");
  }
}
