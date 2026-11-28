import "server-only";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { forgetEvent, recordEvent } from "./attempt-counter";

/** How long one teacher's runner start holds the slot, in seconds. */
export const KICK_CLAIM_SECONDS = 30;

/**
 * Whether this caller may start the job runner for `userId` now: one start per teacher per
 * KICK_CLAIM_SECONDS across ALL server instances. A status poll that finds a job due may start
 * the runner (status-route.ts); the per-job memory throttle there only works inside one instance,
 * so a teacher polling several due jobs, or reaching several instances, could start many
 * runners (each up to 240 s). The claim lives in the `verification` table next to the other
 * short-lived limiter rows: it records first and counts after, so two callers at the same moment
 * cannot both be first, and a caller that loses deletes its own row so that a refusal never
 * extends the window. The row holds only the teacher's internal id.
 */
export async function claimKickSlot<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  userId: string,
  at: Date = new Date(),
): Promise<boolean> {
  const { id, live } = await recordEvent(
    db,
    `jobs-kick:${userId}`,
    at,
    new Date(at.getTime() + KICK_CLAIM_SECONDS * 1000),
  );
  if (live === 1) return true;
  await forgetEvent(db, id);
  return false;
}
