// The app's own daily caps on decorative pictures (D-053), kept well under the provider's free
// allowance. Each call to the provider is reserved first, as a usage event, whatever comes of it.
import "server-only";
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { usageEvents } from "@/lib/db/schema";
import { err, ok, type Result } from "@/lib/result";
import { jakartaDayWindow } from "./quota";

export const TEACHER_DAILY_PICTURES = 10;
export const APP_DAILY_PICTURES = 100;
const EVENT = "illustration_reserved";

type Db<Q extends PgQueryResultHKT, R extends AnyRelations> = PgAsyncDatabase<Q, R>;

async function usedToday<Q extends PgQueryResultHKT, R extends AnyRelations>(
  db: Db<Q, R>,
  now: Date,
  ownerId?: string,
): Promise<number> {
  const { start, end } = jakartaDayWindow(now);
  const [row] = await db
    .select({ n: count() })
    .from(usageEvents)
    .where(
      and(
        eq(usageEvents.event, EVENT),
        gte(usageEvents.createdAt, start),
        lt(usageEvents.createdAt, end),
        ownerId === undefined ? undefined : eq(usageEvents.ownerId, ownerId),
      ),
    );
  return row.n;
}

/**
 * What is left for this teacher today, and which daily cap it is counted against. The app-wide
 * cap is only ever named, never counted out: its number would tell one teacher what all drew.
 */
export async function pictureAllowance<
  Q extends PgQueryResultHKT,
  R extends AnyRelations,
>(
  db: Db<Q, R>,
  input: { ownerId: string; now: Date },
): Promise<{ left: number; cap: "teacher" | "app" }> {
  const own = TEACHER_DAILY_PICTURES - (await usedToday(db, input.now, input.ownerId));
  const app = APP_DAILY_PICTURES - (await usedToday(db, input.now));
  return app < own
    ? { left: Math.max(0, app), cap: "app" }
    : { left: Math.max(0, own), cap: "teacher" };
}

/** How many more pictures this teacher may ask for today, the app-wide cap included. */
export async function picturesLeftToday<
  Q extends PgQueryResultHKT,
  R extends AnyRelations,
>(db: Db<Q, R>, input: { ownerId: string; now: Date }): Promise<number> {
  return (await pictureAllowance(db, input)).left;
}

/**
 * Takes one picture from today's caps, or says which cap is full. One advisory lock serialises
 * every reservation, so two runs cannot both take the last one (relies on READ COMMITTED).
 */
export async function reservePicture<Q extends PgQueryResultHKT, R extends AnyRelations>(
  db: Db<Q, R>,
  input: { ownerId: string; jobId: string; now: Date },
): Promise<Result<null, "teacher" | "app">> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('illustration_quota', 0))`,
    );
    const own = await usedToday(tx, input.now, input.ownerId);
    if (own >= TEACHER_DAILY_PICTURES) return err("teacher" as const);
    if ((await usedToday(tx, input.now)) >= APP_DAILY_PICTURES) {
      return err("app" as const);
    }
    await tx.insert(usageEvents).values({
      ownerId: input.ownerId,
      event: EVENT,
      entityType: "job",
      entityId: input.jobId,
      createdAt: input.now,
    });
    return ok(null);
  });
}
