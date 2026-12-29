import { and, eq, gt, lte, sql } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { verification } from "./schema";

/**
 * Serialises every writer of `identifier` until the end of the surrounding transaction, across
 * all server instances and connections (a transaction-scoped advisory lock, released by commit or
 * rollback, so it is safe behind a transaction-mode pooler). Two identifiers that hash alike only
 * wait for each other; they never share a decision.
 */
export function lockIdentifier<
  TQueryResult extends PgQueryResultHKT,
  TRelations extends AnyRelations,
>(tx: PgAsyncDatabase<TQueryResult, TRelations>, identifier: string) {
  // 64-bit key, like the app's other advisory locks, so unrelated identifiers rarely share one.
  return tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${identifier}, 0))`,
  );
}

/**
 * Claims the single slot named `identifier` for `ttlSeconds`, across all server instances, in the
 * `verification` table next to the app's other short-lived limiter rows. Inside one transaction it
 * takes the identifier's advisory lock, deletes the expired row, and inserts its own row only when
 * no live row is left. So exactly one of several simultaneous callers wins whatever the clocks or
 * the order of their round trips, and a loser writes nothing. A winner keeps its row until it
 * releases it or the time is over.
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
  const id = await db.transaction(async (tx) => {
    await lockIdentifier(tx, identifier);
    await tx
      .delete(verification)
      .where(
        and(eq(verification.identifier, identifier), lte(verification.expiresAt, at)),
      );
    const held = await tx
      .select({ id: verification.id })
      .from(verification)
      .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, at)))
      .limit(1);
    if (held.length > 0) return null;
    const [row] = await tx
      .insert(verification)
      .values({
        identifier,
        value: "1",
        expiresAt: new Date(at.getTime() + ttlSeconds * 1000),
      })
      .returning({ id: verification.id });
    return row.id;
  });
  if (id === null) return { won: false, release: () => Promise.resolve() };
  return {
    won: true,
    release: async () => {
      await db.delete(verification).where(eq(verification.id, id));
    },
  };
}
