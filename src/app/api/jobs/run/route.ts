import { after } from "next/server";
import {
  checkStorageAlerts,
  pruneUnverifiedAccounts,
  sendPendingDigest,
} from "@/features/auth";
import { backfillBankSearchText } from "@/features/bank";
import { settleStrandedRegenerations } from "@/features/generation";
import { purgeExports } from "@/features/export";
import { sweepMaterials } from "@/features/materials";
import { sweepSolver } from "@/features/solver";
import { purgeTrash } from "@/features/trash";
import { getDb } from "@/lib/db/runtime";
import { readCronSecret } from "@/lib/jobs/auth";
import { runDefaultJobs } from "@/lib/jobs/default";
import { recordRun } from "@/lib/jobs/run-record";
import { claimSlot } from "@/lib/db/slot-claim";
import { chainNextRun, resolveChainOrigin } from "@/lib/jobs/chain";
import { getEnv } from "@/lib/env";
import { RUN_LEASE_SECONDS, withRunLease } from "@/lib/jobs/run-lease";

// The slot of a jobs-only run (pruned with the other `jobs-run:` rows).
const JOBS_ONLY_RUN_IDENTIFIER = "jobs-run:jobs-only";
import { handleRunRequest, type RunTrigger } from "@/lib/jobs/run-route";
import { runTick } from "@/lib/jobs/tick";
import { logger } from "@/lib/logger";

// The daily run (vercel.json `crons`, "0 19 * * *" = 02:00 to 02:59 Asia/Jakarta). Vercel facts this
// relies on, each to verify after the first production deploy:
// - Vercel Cron calls the production deployment only (never previews);
// - it sends `GET` with `Authorization: Bearer $CRON_SECRET` (CRON_SECRET set in Vercel);
// - its user agent is `vercel-cron/1.0`;
// - it does not retry a failed call and does not follow redirects (so this path must not redirect);
// - on Hobby it fires somewhere within the scheduled hour, and at most once a day per job.
// POST stays for manual runs and the e2e helper, behind the same Bearer check. GET Route Handlers
// are dynamic by default (Next.js 15+), and this one reads the request headers.

// Vercel Hobby's maximum; the run (housekeeping plus the runner) ends within 240 s of the request.
export const maxDuration = 300;

export function GET(request: Request): Promise<Response> {
  return handle(request, "cron");
}

export function POST(request: Request): Promise<Response> {
  return handle(request, "manual");
}

// Next would otherwise answer HEAD by running GET, a third (mislabelled) way to start the run.
export function HEAD(): Response {
  return new Response(null, {
    status: 405,
    headers: { Allow: "GET, POST", "Cache-Control": "no-store" },
  });
}

function handle(request: Request, trigger: RunTrigger): Promise<Response> {
  // The run's budget counts from here (src/lib/jobs/tick.ts): the runner gets what the
  // housekeeping left of 240 s, so the whole function stays inside its 300 s.
  const startedAt = Date.now();
  // The app's own follow-up call (lib/jobs/chain.ts) skips the housekeeping, which the closing
  // run of the same request already did.
  const jobsOnly = new URL(request.url).searchParams.get("only") === "jobs";
  return Promise.resolve(
    handleRunRequest(
      request,
      readCronSecret(),
      (task) => {
        after(task);
      },
      // Cheap database-only steps first, then the storage ones (decision 11): settle approvals
      // left by regenerations that died (R19); delete unverified sign-ups older than 7 days and
      // expired limit rows; email the admin one digest of the verified accounts no single notice
      // went out for (ADR-0022); fill the search text of questions that predate it; once per Jakarta
      // day purge the expired trash (at most 60 s of new rows plus one 45 s store call); delete
      // the exported files whose 7 days are over (30 s + 15 s); fail materials whose ingestion
      // died and sweep expired upload reservations (20 s + 10 s); delete solver photos 7 days
      // after their session (15 s + 10 s); then email the admin once at 80 and at 100 percent of the
      // app-wide storage cap (one total query and one email). No step starts after 120 s (HOUSEKEEPING_CUTOFF_MS);
      // none throws. The run's record (audit_log `jobs_run`) is written last, in the same task.
      async (runTrigger) => {
        // A run that lost the jobs-only slot did no work and must not spend a follow-up hop.
        let worked = true;
        if (jobsOnly) {
          worked = await runJobsOnly(runTrigger, startedAt);
        } else {
          // One run at a time across server instances: a manual run during the cron, or a retry,
          // would otherwise run the whole housekeeping twice in parallel.
          const leased = await withRunLease(getDb(), async () => {
            logger.info({ module: "jobs", trigger: runTrigger }, "jobs: run started");
            const result = await runTick({
              startedAt,
              housekeeping: [
                { name: "settleRegenerations", run: () => settleStrandedRegenerations() },
                { name: "pruneAccounts", run: () => pruneUnverifiedAccounts() },
                { name: "sendAdminNotices", run: () => sendPendingDigest() },
                // The capped steps get the time left before the cutoff as their budget ceiling.
                {
                  name: "backfillSearchText",
                  run: (left) => backfillBankSearchText(left),
                },
                { name: "purgeTrash", run: (left) => purgeTrash(new Date(), left) },
                { name: "purgeExports", run: (left) => purgeExports(new Date(), left) },
                {
                  name: "sweepMaterials",
                  run: (left) => sweepMaterials(new Date(), left),
                },
                { name: "sweepSolver", run: (left) => sweepSolver(new Date(), left) },
                // Last, so the total it reads already lacks what the sweeps just freed.
                { name: "checkStorageAlerts", run: () => checkStorageAlerts() },
              ],
              runJobs: runDefaultJobs,
            });
            await recordRun(getDb(), { at: new Date(), trigger: runTrigger, result });
          });
          if (!leased.ran) {
            // Only the housekeeping is single-run. The runner is leased per job, so it still runs:
            // a job that came due after the other run claimed its batch must not wait for the next
            // day's run.
            logger.warn(
              { module: "jobs", trigger: runTrigger },
              "jobs: housekeeping skipped, another run holds the lease; running due jobs only",
            );
            worked = await runJobsOnly(runTrigger, startedAt);
          }
        }
        if (worked) await followUp(startedAt);
      },
      trigger,
    ),
  );
}

// At most one jobs-only run at a time, so repeated calls during a long run cannot start many
// runners in parallel.
async function runJobsOnly(runTrigger: RunTrigger, startedAt: number): Promise<boolean> {
  const runner = await claimSlot(
    getDb(),
    JOBS_ONLY_RUN_IDENTIFIER,
    new Date(),
    RUN_LEASE_SECONDS,
  );
  if (!runner.won) {
    logger.warn(
      { module: "jobs", trigger: runTrigger },
      "jobs: run skipped, another run holds the lease and a jobs-only run is going",
    );
    return false;
  }
  try {
    await runTick({ startedAt, housekeeping: [], runJobs: runDefaultJobs });
  } finally {
    await runner.release().catch(() => undefined);
  }
  return true;
}

// The function must be finished well inside maxDuration; the follow-up call is the last thing it does.
const FOLLOW_UP_MARGIN_MS = 30_000;

async function followUp(startedAt: number): Promise<void> {
  try {
    const env = getEnv();
    await chainNextRun({
      db: getDb(),
      now: () => new Date(),
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      fetchFn: fetch,
      origin: resolveChainOrigin(env.BETTER_AUTH_URL),
      secret: env.CRON_SECRET,
      endsAt: startedAt + maxDuration * 1000 - FOLLOW_UP_MARGIN_MS,
    });
  } catch {
    // An invalid environment: the next poll or the daily run picks the job up.
  }
}
