import type { checkDbConnection } from "./client";

export type HealthCheck = Awaited<ReturnType<typeof checkDbConnection>>;

/** How long one database check answers every health request, in milliseconds. */
export const HEALTH_CACHE_MS = 10_000;

let cached: { at: number; result: Promise<HealthCheck> } | null = null;

/**
 * The health route is public and unauthenticated, and each request opens a database connection (it
 * also wakes the hosted database from idle), so anyone could use it to keep the database busy.
 * One check now answers every request for HEALTH_CACHE_MS, and requests that arrive while it is
 * still running share it. A failed check is kept for the same window (a down database is not
 * hammered); a check that throws is not kept, so the next request tries again. Lives in its own
 * file because a Next.js route file may export only its handlers.
 */
export function cachedDbCheck(
  check: () => Promise<HealthCheck>,
  now: number = Date.now(),
): Promise<HealthCheck> {
  if (cached && now - cached.at < HEALTH_CACHE_MS) return cached.result;
  const result = check();
  cached = { at: now, result };
  result.catch(() => {
    if (cached?.result === result) cached = null;
  });
  return result;
}

/** For tests. */
export function resetHealthCache(): void {
  cached = null;
}
