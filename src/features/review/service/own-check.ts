import "server-only";
// The background check of a question the teacher wrote: the same independent solve and comparison
// as for a generated question, handed over when the question is saved. It is shared work on the
// free model, so it is booked like the solver's calls, and the result is a new verification run on
// the version it solved, only while that version is still the current one.
import {
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import {
  claimResultsOf,
  countProviderDeferrals,
  createModelBudget,
  CROSS_CHECK_ESTIMATE_TOKENS,
  CROSS_CHECK_MAX_OUTPUT_TOKENS,
  crossCheckPromptVersion,
  crossCheckVersion,
  decidingClaims,
  insertVerificationRun,
  jakartaDayWindow,
  loadCurrentVersion,
  lockWaitMs,
  MAX_PROVIDER_DEFERRALS,
  MIN_REMAINING_MS,
  neverSent,
  pgCodeOf,
  planSharedWork,
  providerRetryDelayMs,
  QUOTA_RETRY_MS,
  readRecentSpends,
  readSharedWorkSpends,
  SOLVE_QUOTA,
  versionPi,
  aiErrorCode,
  type AnyDb,
  type CrossCheckResult,
  type CurrentVersion,
  type Gateway,
} from "@/features/generation";
import {
  compareValues,
  isEvaluable,
  machineValueOf,
  withUncheckedPart,
} from "@/features/question-types";
import { decideStatus, VERIFIER_VERSION } from "@/features/verification";
import {
  AiProviderError,
  AiQuotaError,
  defaultRouting,
  type AiUsage,
  type TokenBudget,
} from "@/lib/ai";
import { aiCalls, jobs, questions, questionVersions } from "@/lib/db/schema";
import { PermanentJobError, type JobHandler } from "@/lib/jobs/handler";
import { readOverrideNote } from "./decision";
import { disagreementSentence } from "./own-check-sentence";

export const OWN_CHECK_JOB = "check_own_question";
export const OWN_CHECK_DAILY_LIMIT = 15;

const TASK = "check_own_question";
const ROUTE = defaultRouting.solve_independent[0];
const RESERVED = "reserved";
const LIVE = ["queued", "running", "deferred"];
// Why a check got no answer: the shared quota of the day was used up.
const BUDGET = "budget";
const BUDGET_PAUSE_MS = 5 * 60_000;

export type QueueResult = "queued" | "cap" | "skipped" | "budget";

export type OwnCheck =
  | { state: "none" | "agreed" | "unclear" | "failed" | "cap" | "never" }
  /** Contradicted by the checks that need no AI. */
  | { state: "mismatch"; faults?: string[] }
  | { state: "disagreed"; sentence: string | null }
  /** Contradicted, and the teacher keeps the key for this version. */
  | {
      state: "confirmed";
      note: string;
      sentence: string | null;
      ai: boolean;
      faults?: string[];
    }
  | { state: "checking"; jobId: string };

export type ConfirmKeyResult = "saved" | "not_found" | "conflict" | "invalid_note";

interface Target {
  version: CurrentVersion;
  /** What the check of this version found, or null when it has none. */
  crossCheck: {
    verdict?: unknown;
    reason?: unknown;
    cause?: unknown;
    sentence?: unknown;
  } | null;
  /** Whether the solver can be asked: it sees the whole question and there is an answer. */
  checkable: boolean;
  /** A contradiction the solver did not find: it stays one, whatever the solver says. */
  contradicted: boolean;
  disagreed: boolean;
  /** What the checks without AI found wrong, in words. */
  faults: string[];
  /** Why the teacher keeps this version although it is contradicted. */
  keptNote: string | null;
}

// The failed checks of a run, without the one that records the solver's disagreement.
const faultsOf = (checks: unknown): string[] =>
  (Array.isArray(checks) ? (checks as unknown[]) : []).flatMap((check) => {
    const { type, status, detail } = (check ?? {}) as Record<string, unknown>;
    return type !== "cross_check" && status === "fail" && typeof detail === "string"
      ? [detail]
      : [];
  });

/** The machine form of an uraian is kept from its first version: read it from the answer shown. */
export function withShownValue(stored: CurrentVersion): CurrentVersion {
  if (stored.type !== "essay") return stored;
  const unit = (stored.parts as { unit?: string | null } | null)?.unit;
  const machine = machineValueOf(stored.answer.display_md, unit);
  return { ...stored, answer: { ...stored.answer, machine } };
}

// The current version of an own question that is still there, or null.
async function loadTarget(
  db: AnyDb,
  ownerId: string,
  questionId: string,
): Promise<Target | null> {
  const row = (
    await db
      .select({
        origin: questions.origin,
        deletedAt: questions.deletedAt,
        approvalOverride: questions.approvalOverride,
        illustration: questionVersions.illustration,
      })
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .where(and(eq(questions.id, questionId), eq(questions.ownerId, ownerId)))
  ).at(0);
  if (row?.origin !== "manual" || row.deletedAt !== null) return null;
  const stored = await loadCurrentVersion(db, { ownerId, questionId });
  if (!stored) return null;
  const version = withShownValue(stored);
  const found = stored.run?.crossCheck as Target["crossCheck"] | undefined;
  const crossCheck = found ?? null;
  const mismatch = stored.run?.status === "ketidaksesuaian";
  const faults = mismatch ? faultsOf(stored.run?.checks) : [];
  // A fault of the question itself is what to show, also beside an earlier disagreement.
  const disagreed = mismatch && faults.length === 0 && crossCheck?.verdict === "disagree";
  const contradicted = mismatch && !disagreed;
  const override = row.approvalOverride as {
    note?: unknown;
    versionId?: unknown;
  } | null;
  return {
    version,
    crossCheck,
    contradicted,
    disagreed,
    faults,
    keptNote:
      override?.versionId === version.versionId && typeof override.note === "string"
        ? override.note
        : null,
    checkable:
      !contradicted &&
      version.figure === null &&
      row.illustration === null &&
      (version.type !== "essay" || isEvaluable(version.answer.machine)),
  };
}

const settled = (crossCheck: Target["crossCheck"]) =>
  crossCheck !== null && crossCheck.reason !== "unavailable";

const jobsOf = (ownerId: string, versionId: string) =>
  and(
    eq(jobs.ownerId, ownerId),
    eq(jobs.type, OWN_CHECK_JOB),
    sql`${jobs.payload}->>'versionId' = ${versionId}`,
  );

// Checks the owner started today: a run counts while it waits or runs, and once it has reached
// the model. One that ended without a call is given back.
async function checksUsedToday(db: AnyDb, ownerId: string, now: Date): Promise<number> {
  const reachedModel = exists(
    sql`(select 1 from ${aiCalls} where ${aiCalls.jobId} = ${jobs.id} and ${aiCalls.ownerId} = ${jobs.ownerId} and ${aiCalls.errorCode} is distinct from ${RESERVED})`,
  );
  const [row] = await db
    .select({ n: count() })
    .from(jobs)
    .where(
      and(
        eq(jobs.ownerId, ownerId),
        eq(jobs.type, OWN_CHECK_JOB),
        gte(jobs.createdAt, jakartaDayWindow(now).start),
        or(inArray(jobs.status, LIVE), reachedModel),
      ),
    );
  return row.n;
}

/**
 * Hands the current version of an own question to the check, inside the caller's transaction.
 * Skipped when there is nothing to ask, it was answered already, or one is on the way.
 */
export async function queueOwnCheck(
  tx: AnyDb,
  input: { ownerId: string; questionId: string; now: Date },
): Promise<QueueResult> {
  const { ownerId, questionId, now } = input;
  // One at a time per teacher, so neither the cap nor a second job can be raced.
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`own_check:${ownerId}`}, 0))`,
  );
  const target = await loadTarget(tx, ownerId, questionId);
  if (!target || !target.checkable || settled(target.crossCheck)) return "skipped";
  const { versionId } = target.version;
  const waiting = await tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(and(jobsOf(ownerId, versionId), inArray(jobs.status, LIVE)))
    .limit(1);
  if (waiting.length > 0) return "skipped";
  if (target.crossCheck?.cause === BUDGET) {
    const last = await tx
      .select({ createdAt: jobs.createdAt })
      .from(jobs)
      .where(jobsOf(ownerId, versionId))
      .orderBy(desc(jobs.createdAt))
      .limit(1);
    // An earlier version's refusal is carried to versions that never had a job: those may be tried.
    const tried = last.at(0)?.createdAt.getTime() ?? 0;
    if (now.getTime() - tried < BUDGET_PAUSE_MS) return BUDGET;
  }
  if ((await checksUsedToday(tx, ownerId, now)) >= OWN_CHECK_DAILY_LIMIT) return "cap";
  await tx.insert(jobs).values({
    ownerId,
    type: OWN_CHECK_JOB,
    payload: { questionId, versionId },
    runAfter: now,
    createdAt: now,
  });
  return "queued";
}

/** The teacher's "check again". */
export async function recheckOwnQuestion(
  db: AnyDb,
  input: { ownerId: string; questionId: string; now: Date },
): Promise<QueueResult> {
  return db.transaction((tx) => queueOwnCheck(tx, input));
}

/** What the question's page says about the check. Every statement names the owner. */
export async function getOwnCheck(
  db: AnyDb,
  input: { ownerId: string; questionId: string; now: Date },
): Promise<OwnCheck> {
  const { ownerId, questionId, now } = input;
  const target = await loadTarget(db, ownerId, questionId);
  if (!target) return { state: "none" };
  const { crossCheck, contradicted, disagreed, faults, keptNote } = target;
  const found = faults.length > 0 ? { faults } : {};
  const answered = settled(crossCheck);
  const sentence = typeof crossCheck?.sentence === "string" ? crossCheck.sentence : null;
  if (contradicted || disagreed) {
    if (keptNote !== null) {
      // What the AI got belongs only to a disagreement of the AI.
      return {
        state: "confirmed",
        note: keptNote,
        sentence: disagreed ? sentence : null,
        ai: disagreed,
        ...found,
      };
    }
    return disagreed ? { state: "disagreed", sentence } : { state: "mismatch", ...found };
  }
  if (answered) {
    return { state: crossCheck?.verdict === "agree" ? "agreed" : "unclear" };
  }
  if (!target.checkable) return { state: "none" };
  const job = (
    await db
      .select({ id: jobs.id, status: jobs.status })
      .from(jobs)
      .where(jobsOf(ownerId, target.version.versionId))
      .orderBy(desc(jobs.createdAt))
      .limit(1)
  ).at(0);
  if (job && LIVE.includes(job.status)) return { state: "checking", jobId: job.id };
  if (crossCheck || job?.status === "failed") return { state: "failed" };
  return (await checksUsedToday(db, ownerId, now)) >= OWN_CHECK_DAILY_LIMIT
    ? { state: "cap" }
    : { state: "never" };
}

/**
 * The teacher keeps the key of a contradicted own question: the note stands for the version they
 * looked at, so an assessment that holds it can be approved. The row version is the lock.
 */
export async function confirmOwnKey(
  db: AnyDb,
  input: {
    ownerId: string;
    questionId: string;
    versionId: string;
    rowVersion: number;
    note: string;
    now: Date;
  },
): Promise<ConfirmKeyResult> {
  const { ownerId, questionId, versionId, rowVersion, now } = input;
  const note = readOverrideNote(input.note);
  if (note === null) return "invalid_note";
  const target = await loadTarget(db, ownerId, questionId);
  if (!target) return "not_found";
  if (!target.contradicted && !target.disagreed) return "conflict";
  const updated = await db
    .update(questions)
    .set({
      approvalOverride: { note, versionId, at: now.toISOString() },
      rowVersion: sql`${questions.rowVersion} + 1`,
      updatedAt: now,
    })
    .where(
      and(
        eq(questions.id, questionId),
        eq(questions.ownerId, ownerId),
        eq(questions.rowVersion, rowVersion),
        eq(questions.currentVersionId, versionId),
        eq(questions.approvedVersionId, versionId),
        isNotNull(questions.bankedAt),
        isNull(questions.deletedAt),
      ),
    )
    .returning({ id: questions.id });
  return updated.length > 0 ? "saved" : "conflict";
}

// The comparison of generated questions takes the marked option's letter for the answer when a
// value is a formula or carries a unit. Where both values can be read, a teacher's key is
// confirmed only if they do not contradict.
function withValues(version: CurrentVersion, result: CrossCheckResult): CrossCheckResult {
  const choice = version.type === "multiple_choice" || version.type === "two_tier";
  const contradicts =
    choice &&
    result.verdict === "agree" &&
    compareValues(result.details.machine, version.answer.display_md, {
      a: "machine",
    }) === "different";
  return contradicts ? { ...result, verdict: "unknown" } : result;
}

export interface OwnCheckDeps {
  db: AnyDb;
  gatewayFor: (budget: TokenBudget, version: CurrentVersion) => Gateway;
  now?: () => Date;
}

type Booking =
  | { kind: "wait" }
  | { kind: "no_budget" }
  | {
      kind: "booked";
      spends: Awaited<ReturnType<typeof readRecentSpends>>;
      id: string;
    };

export function createOwnCheckHandler(deps: OwnCheckDeps): JobHandler {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());

  return async (ctx) => {
    const { questionId, versionId } = (ctx.job.payload ?? {}) as Record<string, unknown>;
    if (typeof questionId !== "string" || typeof versionId !== "string") {
      throw new PermanentJobError("check_invalid", "The check job payload is not valid.");
    }
    const { ownerId } = ctx;
    const done = { kind: "done" as const };
    // What is left to ask about this version: nothing once it moved on or was answered.
    const pending = async (handle: AnyDb) => {
      const target = await loadTarget(handle, ownerId, questionId);
      return target?.version.versionId === versionId &&
        target.checkable &&
        !settled(target.crossCheck)
        ? target
        : null;
    };
    const target = await pending(db);
    if (!target) return done;
    const { version } = target;
    if (ctx.deadline - clock().getTime() < MIN_REMAINING_MS) {
      return { kind: "defer", runAfter: new Date(ctx.deadline) };
    }

    /** Writes the run under the question's lock, if the version is still the one to answer. */
    const write = (result: CrossCheckResult | null, cause?: typeof BUDGET) =>
      db.transaction(async (tx) => {
        await tx
          .select({ id: questions.id })
          .from(questions)
          .where(and(eq(questions.id, questionId), eq(questions.ownerId, ownerId)))
          .for("update");
        const found = await pending(tx);
        if (!found) return;
        const { version: fresh, crossCheck: before } = found;
        // The same failure is already on record: one more row would say nothing new.
        if (!result && before?.reason === "unavailable" && before.cause === cause) return;
        const claims = claimResultsOf(fresh);
        const verdict = result?.verdict ?? "unknown";
        const open = withUncheckedPart(
          fresh.type,
          decideStatus(
            decidingClaims(fresh.type, claims, fresh.answer.machine),
            verdict,
            versionPi(fresh) !== undefined,
          ).status,
        );
        const sentence =
          result && verdict === "disagree"
            ? disagreementSentence(fresh, result.details)
            : null;
        await insertVerificationRun(tx, {
          ownerId,
          versionId,
          verifierVersion: VERIFIER_VERSION,
          status: open.status,
          checks: [
            ...claims.map((claim) => ({
              type: claim.claim.type,
              status: claim.status,
              detail: claim.detail,
            })),
            ...(sentence
              ? [{ type: "cross_check", status: "fail", detail: sentence }]
              : []),
            ...open.checks,
          ],
          crossCheck: result
            ? {
                provider: result.provider,
                model: result.model,
                verdict,
                ...result.details,
                ...(sentence ? { sentence } : {}),
              }
            : {
                provider: ROUTE.provider,
                model: ROUTE.model,
                verdict,
                reason: "unavailable",
                ...(cause ? { cause } : {}),
              },
          now: clock(),
        });
      });

    let booked: Booking;
    try {
      booked = await db.transaction(async (tx): Promise<Booking> => {
        const waitMs = lockWaitMs(ctx.deadline, clock().getTime());
        await tx.execute(sql.raw(`set local lock_timeout = '${String(waitMs)}ms'`));
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`ai:${ROUTE.model}`}, 0))`,
        );
        await tx.execute(sql.raw("set local lock_timeout = 0"));
        const now = clock();
        const spends = await readRecentSpends(tx, ROUTE.model, now);
        const plan = planSharedWork({
          spends,
          sharedSpends: await readSharedWorkSpends(tx, ROUTE.model, now),
          estimate: CROSS_CHECK_ESTIMATE_TOKENS,
          perDay: SOLVE_QUOTA.perDay,
          now,
        });
        if (!plan.ok) return { kind: "no_budget" };
        const [row] = await tx
          .insert(aiCalls)
          .values({
            ownerId,
            jobId: ctx.job.id,
            task: TASK,
            provider: ROUTE.provider,
            model: ROUTE.model,
            promptVersion: crossCheckPromptVersion(version.type),
            inputTokens: CROSS_CHECK_ESTIMATE_TOKENS - CROSS_CHECK_MAX_OUTPUT_TOKENS,
            outputTokens: CROSS_CHECK_MAX_OUTPUT_TOKENS,
            outcome: "error",
            errorCode: RESERVED,
            createdAt: now,
          })
          .returning({ id: aiCalls.id });
        return { kind: "booked", spends, id: row.id };
      });
    } catch (error) {
      if (pgCodeOf(error) !== "55P03") throw error;
      booked = { kind: "wait" };
    }
    if (booked.kind === "wait") {
      return { kind: "defer", runAfter: new Date(ctx.deadline) };
    }
    // The day's share is used up: the teacher can ask again, rather than watch it wait.
    if (booked.kind === "no_budget") {
      await write(null, BUDGET);
      return done;
    }

    const spent: AiUsage = { inputTokens: 0, outputTokens: 0 };
    const startedAt = clock().getTime();
    const ours = and(eq(aiCalls.id, booked.id), eq(aiCalls.errorCode, RESERVED));
    const settle = (outcome: "ok" | "error", errorCode: string | null) =>
      db
        .update(aiCalls)
        .set({
          inputTokens: spent.inputTokens,
          outputTokens: spent.outputTokens,
          latencyMs: clock().getTime() - startedAt,
          outcome,
          errorCode,
        })
        .where(ours);

    let result: CrossCheckResult;
    try {
      result = await crossCheckVersion(
        deps.gatewayFor(
          createModelBudget(ROUTE.model, booked.spends, () => clock().getTime()),
          version,
        ),
        version,
        {
          // The teacher's own text: only zero-retention routes take it.
          dataClass: "C1",
          maxOutputTokens: CROSS_CHECK_MAX_OUTPUT_TOKENS,
          onUsage: (usage) => {
            spent.inputTokens += usage.inputTokens;
            spent.outputTokens += usage.outputTokens;
          },
        },
      );
    } catch (error) {
      const unsent = neverSent(error, spent);
      const limited = error instanceof AiProviderError && error.kind === "rate_limited";
      const again =
        limited &&
        (await countProviderDeferrals(db, { ownerId, jobId: ctx.job.id })) <
          MAX_PROVIDER_DEFERRALS;
      if (unsent) await db.delete(aiCalls).where(ours);
      else await settle("error", again ? "provider_rate_limited" : aiErrorCode(error));
      // The minute is full, or the provider said to wait.
      if (again || (unsent && error instanceof AiQuotaError)) {
        const wait = again ? providerRetryDelayMs(error.retryAfterMs) : QUOTA_RETRY_MS;
        return { kind: "defer", runAfter: new Date(clock().getTime() + wait) };
      }
      await write(null);
      return done;
    }
    await settle("ok", null);
    await write(withValues(version, result));
    return done;
  };
}
