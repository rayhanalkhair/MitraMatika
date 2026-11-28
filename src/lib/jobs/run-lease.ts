import "server-only";
import { and, count, eq, gt, lte } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { verification } from "@/lib/db/schema";

const IDENTIFIER = "jobs-run:lease";

/**
 * How long a run's lease lives if the run never releases it (its function was killed): longer than
 * the 300 s the function may take, so a live run is never overtaken, short enough that the next
 * hourly or daily run is not blocked for long.
 */
export const RUN_LEASE_SECONDS = 600;

/**
 * Runs `task` only when no other scheduled run holds the lease, across all server instances, and
 * releases the lease afterwards (also when the task throws). Used by `/api/jobs/run`: two
 * overlapping calls (a manual run during the cron, or a retry) would otherwise run the whole
 * housekeeping twice in parallel. The runner itself is already lease guarded per job; this guards
 * the housekeeping around it. It records first and counts after, in the `verification` table next
 * to the other short-lived limiter rows, so two callers at the same moment cannot both win; the
 * loser deletes its own row and does nothing.
 */
export async function withRunLease<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  task: () => Promise<void>,
  at: Date = new Date(),
): Promise<{ ran: boolean }> {
  await db
    .delete(verification)
    .where(and(eq(verification.identifier, IDENTIFIER), lte(verification.expiresAt, at)));
  const [row] = await db
    .insert(verification)
    .values({
      identifier: IDENTIFIER,
      value: "1",
      expiresAt: new Date(at.getTime() + RUN_LEASE_SECONDS * 1000),
    })
    .returning({ id: verification.id });
  const [live] = await db
    .select({ n: count() })
    .from(verification)
    .where(and(eq(verification.identifier, IDENTIFIER), gt(verification.expiresAt, at)));
  if (live.n !== 1) {
    await db.delete(verification).where(eq(verification.id, row.id));
    return { ran: false };
  }
  try {
    await task();
    return { ran: true };
  } finally {
    await db.delete(verification).where(eq(verification.id, row.id));
  }
}
