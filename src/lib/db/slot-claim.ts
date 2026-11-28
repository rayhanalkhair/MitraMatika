import { and, asc, eq, gt, lte, sql } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { verification } from "./schema";

// Arrival order inside one millisecond. The request's time has only millisecond resolution here,
// and a random id must not decide which of two requests came first, so each request adds a few
// microseconds from a counter of this process to its rows' created_at (the column keeps
// microseconds). Requests from different server instances in the very same millisecond are
// separated by the id: still exactly one winner.
let arrivalCounter = 0;
export const arrivalStamp = (at: Date) =>
  sql`${at.toISOString()}::timestamp + ${++arrivalCounter % 1000} * interval '1 microsecond'`;

/**
 * Claims the single slot named `identifier` for `ttlSeconds`, across all server instances, in the
 * `verification` table next to the app's other short-lived limiter rows. It records first and
 * counts after: the caller's row is in the table before it looks, and the row that ARRIVED first
 * (created_at with its microsecond stamp, then id) holds the slot. So when several callers come
 * together exactly one wins, and none of them loses together with the others (counting rows and
 * demanding "only mine" would let two simultaneous callers both give up). A loser deletes only its
 * own row. A winner keeps its row until it releases it or the time is over.
 */
export async function claimSlot<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(
  db: PgAsyncDatabase<TQueryResult, TRelations>,
  identifier: string,
  at: Date,
  ttlSeconds: number,
): Promise<{ won: boolean; release: () => Promise<void> }> {
  await db
    .delete(verification)
    .where(and(eq(verification.identifier, identifier), lte(verification.expiresAt, at)));
  const [row] = await db
    .insert(verification)
    .values({
      identifier,
      value: "1",
      expiresAt: new Date(at.getTime() + ttlSeconds * 1000),
      createdAt: arrivalStamp(at),
    })
    .returning({ id: verification.id });
  const order = await db
    .select({ id: verification.id })
    .from(verification)
    .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, at)))
    .orderBy(asc(verification.createdAt), asc(verification.id))
    .limit(1);
  const release = async () => {
    await db.delete(verification).where(eq(verification.id, row.id));
  };
  const won = order[0]?.id === row.id;
  if (!won) await release();
  return { won, release };
}
