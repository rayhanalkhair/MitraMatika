import "server-only";
import { eq } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { DEFAULT_ANSWER_RULES, parseAnswerRules, type AnswerRules } from "./answer-rules";
import { profiles } from "./db/schema";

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
