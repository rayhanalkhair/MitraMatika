import "server-only";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { claimSlot } from "@/lib/db/slot-claim";

/** How long one teacher's runner start holds the slot, in seconds. */
export const KICK_CLAIM_SECONDS = 30;

/** The `verification` identifier of a teacher's slot (account deletion and the pruning know it). */
export const kickIdentifier = (userId: string) => `jobs-kick:${userId}`;

/**
 * Whether this caller may start the job runner for `userId` now: one start per teacher per
 * KICK_CLAIM_SECONDS across ALL server instances. A status poll that finds a job due may start
 * the runner (status-route.ts); the per-job memory throttle there only works inside one instance,
 * so a teacher polling several due jobs, or reaching several instances, could start many
 * runners (each up to 240 s). The claim lives in the `verification` table next to the other
 * short-lived limiter rows and is decided by arrival order (slot-claim.ts), so two polls at the
 * same moment give the slot to exactly one of them. The row holds only the teacher's internal id;
 * account deletion removes it and expired rows are pruned.
 */
export async function claimKickSlot<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  userId: string,
  at: Date = new Date(),
): Promise<boolean> {
  return (await claimSlot(db, kickIdentifier(userId), at, KICK_CLAIM_SECONDS)).won;
}
