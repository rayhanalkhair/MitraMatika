// The follow-up run (ADR-0020 point 4): a 20-question request is four batches, and the model's
// per-minute budget lets one batch run each minute. A deferred batch would otherwise wait for the
// teacher's status poll or the daily run, so the closing run asks the app to run once more.
//
// A second invocation is the only way to get a fresh function time limit, so this is a signed call
// from the app to its own `/api/jobs/run`. Rules that keep it safe:
// - the host comes from the environment (`BETTER_AUTH_URL`), never from a request; https only
//   (plain http for localhost in development), no credentials in the URL, no redirects followed;
// - the path and the method are fixed; the secret goes only in the Authorization header;
// - at most MAX_HOPS calls per job, counted in the job's progress BEFORE the call, so a failing
//   call still uses a hop;
// - the secret and the response body are never logged: a refusal is reported by its status.
import "server-only";
import { and, asc, inArray, lte, sql } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { jobs } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { MIN_SECRET_LENGTH } from "./auth";

// Room for the most batches one request can have (30 questions, one per batch) and their retries.
export const MAX_HOPS = 40;
/** A batch due within this long is waited for; a later one is left to the poll and the daily run. */
export const CHAIN_WINDOW_MS = 90_000;
/** Job types the follow-up run is for. */
export const CHAIN_JOB_TYPE = "generate_batch";
const CALL_TIMEOUT_MS = 10_000;
// The call itself needs a moment after the wait.
const CALL_MARGIN_MS = 15_000;
const ACTIVE = ["queued", "deferred"];
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type ChainResult =
  { kind: "none" } | { kind: "called"; hops: number } | { kind: "failed"; hops: number };

/** The app's own origin, or undefined when the value cannot safely be called with a secret. */
export function resolveChainOrigin(value: string | undefined): string | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (url.username || url.password) return undefined;
  const local = LOCAL_HOSTS.has(url.hostname);
  if (url.protocol === "https:" || (url.protocol === "http:" && local)) return url.origin;
  return undefined;
}

export interface ChainInput<
  TQueryResult extends PgQueryResultHKT = PgQueryResultHKT,
  TRelations extends AnyRelations = AnyRelations,
> {
  db: PgAsyncDatabase<TQueryResult, TRelations>;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  fetchFn: typeof fetch;
  /** Already resolved with resolveChainOrigin. */
  origin: string | undefined;
  secret: string | undefined;
  /** Epoch ms by which the function must be finished (a margin inside its time limit). */
  endsAt: number;
}

/**
 * After a run: if a batch is due within CHAIN_WINDOW_MS and there is time to wait for it, count one
 * hop on its job, wait until it is due and ask the app to run again. Never throws.
 */
export async function chainNextRun(input: ChainInput): Promise<ChainResult> {
  const { db, now, origin, secret } = input;
  if (!origin || !secret || secret.length < MIN_SECRET_LENGTH) return { kind: "none" };
  try {
    const hopsOf = sql<number>`coalesce((${jobs.progress}->>'hops')::int, 0)`;
    const candidate = (
      await db
        .select({ id: jobs.id, runAfter: jobs.runAfter, hops: hopsOf })
        .from(jobs)
        .where(
          and(
            sql`${jobs.type} = ${CHAIN_JOB_TYPE}`,
            inArray(jobs.status, ACTIVE),
            lte(jobs.runAfter, new Date(now().getTime() + CHAIN_WINDOW_MS)),
            sql`${hopsOf} < ${MAX_HOPS}`,
          ),
        )
        .orderBy(asc(jobs.runAfter))
        .limit(1)
    ).at(0);
    if (!candidate) return { kind: "none" };

    const waitMs = Math.max(0, candidate.runAfter.getTime() - now().getTime());
    if (now().getTime() + waitMs + CALL_MARGIN_MS > input.endsAt) return { kind: "none" };

    // The hop is counted before the call; a concurrent run that counted first wins and this one
    // stops, so two runs cannot both spend the same hop.
    const hops = candidate.hops + 1;
    const counted = await db
      .update(jobs)
      .set({
        // As text first: postgres.js would JSON-encode the string again if it were bound as jsonb.
        // Progress that is not an object cannot hold the count, so it starts over.
        progress: sql`case when jsonb_typeof(${jobs.progress}) = 'object' then ${jobs.progress} else '{}'::jsonb end || ${JSON.stringify({ hops })}::text::jsonb`,
      })
      .where(
        and(
          sql`${jobs.id} = ${candidate.id}`,
          inArray(jobs.status, ACTIVE),
          sql`${hopsOf} = ${candidate.hops}`,
        ),
      )
      .returning({ id: jobs.id });
    if (counted.length === 0) return { kind: "none" };

    if (waitMs > 0) await input.sleep(waitMs);
    try {
      const response = await input.fetchFn(`${origin}/api/jobs/run?only=jobs`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}` },
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
      });
      if (response.status !== 202) {
        logger.warn(
          { module: "jobs", status: response.status },
          "jobs: the follow-up run was refused",
        );
        return { kind: "failed", hops };
      }
      return { kind: "called", hops };
    } catch (error) {
      // The error's name only: its message could carry the request.
      logger.warn(
        { module: "jobs", err: error instanceof Error ? error.name : typeof error },
        "jobs: the follow-up run could not be made",
      );
      return { kind: "failed", hops };
    }
  } catch (error) {
    logger.warn(
      { module: "jobs", err: error instanceof Error ? error.name : typeof error },
      "jobs: the follow-up run could not be planned",
    );
    return { kind: "none" };
  }
}
