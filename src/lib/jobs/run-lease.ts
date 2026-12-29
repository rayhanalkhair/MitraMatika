import "server-only";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { claimSlot } from "@/lib/db/slot-claim";
import { logger } from "@/lib/logger";

/** The `verification` identifier of the scheduled-run lease (pruned by prune-limit-rows.ts). */
export const RUN_LEASE_IDENTIFIER = "jobs-run:lease";

/**
 * How long a run's lease lives if the run never releases it (its function was killed): just past
 * the 300 s the function may take, so a live run is never overtaken and a dead one blocks the next
 * hourly or daily run for as short a time as possible.
 */
export const RUN_LEASE_SECONDS = 330;

/**
 * Runs `task` only when no other scheduled run holds the lease, across all server instances, and
 * releases the lease afterwards (also when the task throws). Used by `/api/jobs/run`: two
 * overlapping calls (a manual run during the cron, or a retry) would otherwise run the whole
 * housekeeping twice in parallel. The runner itself is already lease guarded per job; this guards
 * the housekeeping around it. The winner is the caller that arrived first (see slot-claim.ts), so
 * when a cron and a kick arrive together exactly one runs and the other skips: they never both
 * give up, which would skip the day's only run.
 */
export async function withRunLease<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  task: () => Promise<void>,
  at: Date = new Date(),
): Promise<{ ran: boolean }> {
  const lease = await claimSlot(db, RUN_LEASE_IDENTIFIER, at, RUN_LEASE_SECONDS);
  if (!lease.won) return { ran: false };
  try {
    await task();
    return { ran: true };
  } finally {
    // A failed release must not hide the task's result or error: the lease expires by itself.
    try {
      await lease.release();
    } catch (error) {
      logger.error(
        { module: "jobs", errorName: error instanceof Error ? error.name : "unknown" },
        "jobs: could not release the run lease; it expires by itself",
      );
    }
  }
}
