import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  AiOutputError,
  AiPolicyError,
  AiProviderError,
  AiQuotaError,
  defaultRouting,
  type AiUsage,
  type TokenBudget,
} from "@/lib/ai";
import { recordAudit, recordUsage } from "@/lib/events/recorders";
import {
  PermanentJobError,
  RetryableJobError,
  type HandlerResult,
  type JobContext,
  type JobHandler,
} from "@/lib/jobs/handler";
import type { Progress } from "@/lib/jobs/types";
import { createCurriculumRepository } from "@/features/curriculum";
import { MIN_SET_SIZE } from "@/lib/question-types";
import { AUDIT_DRAFTS_GENERATED } from "./audit";
import { buildContextPack } from "./context-pack";
import { generateBatchOf, generationPromptVersion } from "./generate-by-type";
import {
  claimTopUp,
  countDrafts,
  countProviderDeferrals,
  countRepairDeferrals,
  finishedBatchNumbers,
  insertAiCall,
  listDraftLevels,
  listDraftStems,
  loadRequest,
  persistDrafts,
  releaseTopUp,
  setRequestStatus,
  topUpTried,
  topUpVersion,
  type AnyDb,
} from "./persist";
import { enqueueRequestPictures } from "./illustrate";
import {
  avoidStemsBlock,
  materialContextBudget,
  type GenerateMcParams,
} from "./prompts/generate-mc.id";
import {
  materialSelectionSchema,
  type MaterialSelection,
} from "../schema/material-selection";
import { validateCitations } from "./citations";
import { buildMaterialContext, estimateTokens } from "./material-context";
import { citationSources, type MaterialPack } from "./material-sources";
import type { TopicDetail } from "@/features/curriculum";
import {
  createGenerationBudget,
  batchReservation,
  estimateBatchTokens,
  figureTokens,
  GENERATE_QUOTA,
  STIMULUS_OUTPUT_TOKENS,
  planQuota,
  readRecentSpends,
} from "./quota";
import { generationParamsSchema } from "./request-params";
import { hashSeed } from "@/lib/seeded-shuffle";
import {
  aiErrorCode,
  lockWaitMs,
  MAX_PROVIDER_DEFERRALS,
  MIN_REMAINING_MS,
  pgCodeOf,
  providerRetryDelayMs,
  QUOTA_RETRY_MS,
  type Gateway,
} from "./step-support";
import {
  figureOf,
  liftMarkdownTable,
  unmarkExtraInfo,
  stimulusFindings,
  refusingFindings,
  fitNewQuestion,
  typeDef,
} from "@/features/question-types";
import { answerDefaultsFor } from "./answer-defaults";
import { planBatches, planTopUps, type BatchPlan } from "./plan-batches";
import { requestStatusCounts, verifyRequest, type StatusCounts } from "./verify-batch";
import { logger } from "@/lib/logger";

export type { Gateway };

export interface GenerateBatchDeps {
  db: AnyDb;
  createGateway: (budget: TokenBudget) => Gateway;
  now?: () => Date;
  // Run the verification phase (claims, cross-check, regeneration) after the drafts are saved.
  // Default true; only the generation-only tests turn it off.
  verify?: boolean;
  /** Whether pictures are offered; the configured feature by default. */
  picturesAvailable?: () => boolean;
}

const payloadSchema = z.object({ requestId: z.guid() });
const PRIMARY_ROUTE = defaultRouting.generate_questions[0];

// Raised inside the handler when the drafts could not be written; its text is never shown.
class PersistFailedError extends Error {}

// Every error this handler throws on purpose is a RetryableJobError: a fixed, sanitized message and
// a code the status page maps to copy. Anything else (for example a database error) is replaced by
// one of these before it can be stored.

// The model answered, but no returned question survived the structural checks. It carries counts
// only (never question text) so the failure event can say what was wrong.
class StructuralFailedError extends RetryableJobError {
  rejected: number;
  findings: Record<string, number>;
  figurePaths: Record<string, number>;
  constructor(
    rejected: number,
    findings: Record<string, number>,
    figurePaths: Record<string, number>,
  ) {
    super("structural_failed", "Tidak ada soal yang lolos pemeriksaan struktur.");
    this.rejected = rejected;
    this.findings = findings;
    this.figurePaths = figurePaths;
  }
}

function countOf(keys: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const key of keys) counts[key] = (counts[key] ?? 0) + 1;
  return counts;
}

const mismatchMetadata = (count = 0) => (count > 0 ? { levelMismatches: count } : {});

const pathMetadata = (figurePaths: Record<string, number>) =>
  Object.keys(figurePaths).length > 0 ? { figurePaths } : {};

// A batch may have one contradicted question regenerated; its price is part of the batch's estimate.
const MAX_REGENERATIONS_PER_BATCH = 1;

// The longest provider limit a top-up waits out: one question is not worth a longer wait.
const TOP_UP_MAX_WAIT_MS = 5 * 60_000;

// What the batches of a request have found so far. It travels in the job's progress from step to
// step, so the one completion event at the end is about the whole request.
interface Tally {
  rejected: number;
  findings: Record<string, number>;
  levelMismatches: number;
  durationMs: number;
}

const emptyTally = (): Tally => ({
  rejected: 0,
  findings: {},
  levelMismatches: 0,
  durationMs: 0,
});

const carrySchema = z.object({
  hops: z.number().int().min(0).optional(),
  acc: z
    .object({
      rejected: z.number().default(0),
      findings: z.record(z.string(), z.number()).default({}),
      levelMismatches: z.number().default(0),
      durationMs: z.number().default(0),
    })
    .optional(),
});

// The follow-up run's hop count and the running tally, from the previous step's progress.
function readCarry(progress: Progress | null): { hops?: number; tally: Tally } {
  const parsed = carrySchema.safeParse(progress ?? {});
  return {
    ...(parsed.success && parsed.data.hops !== undefined
      ? { hops: parsed.data.hops }
      : {}),
    tally: parsed.success && parsed.data.acc ? parsed.data.acc : emptyTally(),
  };
}

function addTally(tally: Tally, batch: Tally): Tally {
  const findings = { ...tally.findings };
  for (const [code, count] of Object.entries(batch.findings)) {
    findings[code] = (findings[code] ?? 0) + count;
  }
  return {
    rejected: tally.rejected + batch.rejected,
    findings,
    levelMismatches: tally.levelMismatches + batch.levelMismatches,
    durationMs: tally.durationMs + batch.durationMs,
  };
}

type CallOutcome =
  | { kind: "already_saved"; count: number }
  | { kind: "wait" }
  | { kind: "deferred"; resumeAt: Date; messageKey: "quota_daily" }
  | { kind: "quota"; resumeAt: Date; messageKey: "quota_daily" | "quota_minute" }
  | { kind: "provider_limited"; resumeAt: Date }
  | {
      kind: "saved";
      count: number;
      durationMs: number;
      rejected: number;
      findings: Record<string, number>;
      figurePaths: Record<string, number>;
      // Kept questions whose own level differs from the slot's target (recorded, not refused).
      levelMismatches: number;
    }
  | { kind: "failed"; error: unknown };

function errorCodeOf(error: unknown): string {
  return error instanceof PersistFailedError ? "persist_failed" : aiErrorCode(error);
}

/**
 * Job handler for `generate_batch`: loads the request (owner and job must match), generates a
 * batch through the gateway, saves drafts atomically, then runs verification. Idempotent per step:
 * the runner may repeat it after a crash. Quota or provider limits end in a `defer`, a bad request
 * in a `PermanentJobError`, other failures in a retry.
 */
export function createGenerateBatchHandler(deps: GenerateBatchDeps): JobHandler {
  const now = deps.now ?? (() => new Date());
  const curriculum = createCurriculumRepository(deps.db);
  const verifyEnabled = deps.verify ?? true;

  // Pictures are decoration: a failure to queue them never fails the request.
  async function queuePictures(requestId: string, ownerId: string): Promise<void> {
    try {
      await enqueueRequestPictures(deps.db, {
        ownerId,
        requestId,
        now: now(),
        available: deps.picturesAvailable,
      });
    } catch (error) {
      logger.error(
        { module: "generation", code: pgCodeOf(error) },
        "generate_batch: could not queue the pictures",
      );
    }
  }

  async function run(ctx: JobContext, requestId: string): Promise<HandlerResult> {
    const { job, ownerId } = ctx;

    const request = await loadRequest(deps.db, { requestId, ownerId, jobId: job.id });
    if (!request) {
      throw new PermanentJobError(
        "request_not_found",
        "Permintaan pembuatan soal tidak ditemukan.",
      );
    }
    const parsed = generationParamsSchema.safeParse(request.params);
    if (!parsed.success) {
      throw new PermanentJobError(
        "invalid_params",
        "Parameter permintaan pembuatan soal tidak valid.",
      );
    }
    const params = parsed.data;
    // The request is written in batches of at most 5, one batch per step. The plan is worked out
    // from the stored params alone, so a resumed job rebuilds the same one.
    const plan = planBatches(params);
    // A top-up is numbered after the planned batches: it has no place in "batch 2 of 4".
    const isTopUp = (batch: BatchPlan) => batch.index >= plan.length;
    const carried = readCarry(ctx.progress);
    // Material mode (plan decision 8): the selection is checked again for this owner every time
    // the material is read, so a material trashed or changed since the request gives nothing.
    let selection: MaterialSelection | null = null;
    if (request.mode === "material") {
      const parsedSelection = materialSelectionSchema.safeParse(request.sourceSelection);
      if (!parsedSelection.success) {
        throw new PermanentJobError(
          "invalid_params",
          "Parameter permintaan pembuatan soal tidak valid.",
        );
      }
      selection = parsedSelection.data;
    }
    // The material's passages for a call of `count` questions (`pack` null when nothing is
    // usable; `unrelated` when the pages are readable but none matches the topic) and their tokens.
    const loadMaterial = async (
      topicId: string,
      count: number,
      type: BatchPlan["type"],
      set?: BatchPlan,
      reserved = 0,
    ): Promise<{ pack: MaterialPack | null; unrelated: boolean; tokens: number }> => {
      if (!selection) return { pack: null, unrelated: false, tokens: 0 };
      const context = await buildMaterialContext(deps.db, {
        ownerId,
        materialId: selection.materialId,
        selection,
        topicId,
        maxTokens:
          materialContextBudget(
            count,
            type,
            params.figures === "auto" && set?.figures !== false,
            set?.stimulusSet === true,
          ) - reserved,
      });
      return {
        pack:
          context.passages.length > 0
            ? { materialId: selection.materialId, passages: context.passages }
            : null,
        unrelated: context.unrelated === true,
        tokens: context.tokens,
      };
    };
    // Material text is teacher content (C2): only zero-retention routes (Groq) may receive it,
    // and when their quota is out the job defers (no fallback, decision 9).
    const packFor = (
      topic: TopicDetail,
      material: MaterialPack | null,
      batch?: BatchPlan,
    ): GenerateMcParams => {
      const pack = buildContextPack(topic, params, batch);
      return material
        ? {
            ...pack,
            dataClass: "C2",
            passages: material.passages.map((passage) => ({
              id: passage.id,
              text: passage.text,
            })),
          }
        : pack;
    };

    // `done` is the number of questions written so far, over all batches. A request of one batch
    // keeps the small shape it always had; a longer one also carries where it is (batch, the
    // question range, the running tally) and the follow-up run's hop count.
    const progress = (
      step: string,
      done: number,
      extra: { batch?: BatchPlan; tally?: Tally; messageKey?: string } = {},
    ): Progress => {
      const tally = extra.tally ?? carried.tally;
      return {
        step,
        done,
        total: params.quantity,
        ...(plan.length > 1
          ? {
              batches: plan.length,
              ...(extra.batch && !isTopUp(extra.batch)
                ? {
                    batch: extra.batch.index + 1,
                    from: extra.batch.start + 1,
                    to: extra.batch.start + extra.batch.count,
                  }
                : {}),
              acc: tally,
            }
          : // A later step (a top-up, a deferred check) reports on this call too.
            step !== "saved" && (tally.durationMs > 0 || tally.rejected > 0)
            ? { acc: tally }
            : {}),
        ...(carried.hops !== undefined ? { hops: carried.hops } : {}),
        ...(extra.messageKey ? { messageKey: extra.messageKey } : {}),
      };
    };

    if (request.status === "cancelled") {
      return { kind: "done", progress: progress("cancelled", 0) };
    }

    const savedAtStart = await countDrafts(deps.db, { requestId, ownerId });
    const written = new Set(await finishedBatchNumbers(deps.db, { requestId, ownerId }));
    const next = plan.find((batch) => !written.has(batch.index + 1));
    const completed = request.status === "succeeded" || request.status === "partial";

    const topUps = async () =>
      planTopUps(plan, await listDraftLevels(deps.db, { requestId, ownerId }));
    // The next short batch still owed its one extra call.
    const pendingTopUp = async (): Promise<BatchPlan | undefined> => {
      if (completed) return undefined;
      const saved = await finishedBatchNumbers(deps.db, { requestId, ownerId });
      for (const topUp of await topUps()) {
        const batchNo = topUp.index + 1;
        if (saved.includes(batchNo)) continue;
        if (!(await topUpTried(deps.db, { ownerId, jobId: job.id, batchNo }))) {
          return topUp;
        }
      }
      return undefined;
    };

    // Not enough runner time left (or the model lock is busy): hand the job back to run when the
    // runner budget ends. "continue" would be claimed again at once and spin.
    const waiting = (batch?: BatchPlan): HandlerResult => ({
      kind: "defer",
      runAfter: new Date(ctx.deadline),
      progress: progress("waiting", savedAtStart, { batch }),
    });

    // Every batch is written and checked: complete the request. A re-run of an already completed
    // request must not count the completion twice.
    const complete = async (
      saved: number,
      tally: Tally,
      verified?: { counts: StatusCounts; regenerated: number },
    ): Promise<HandlerResult> => {
      // Queued before the request reads as finished, so the review page never misses them.
      if (params.pictures && selection === null) {
        await queuePictures(requestId, ownerId);
      }
      const status = saved >= params.quantity ? "succeeded" : "partial";
      await setRequestStatus(deps.db, {
        requestId,
        ownerId,
        jobId: job.id,
        status,
        now: now(),
      });
      if (!completed) {
        await recordUsage(deps.db, {
          ownerId,
          event: "generation_completed",
          entityType: "generation_request",
          entityId: requestId,
          durationMs: tally.durationMs > 0 ? tally.durationMs : undefined,
          metadata: {
            requested: params.quantity,
            returned: saved,
            status,
            rejected: tally.rejected,
            findings: tally.findings,
            ...mismatchMetadata(tally.levelMismatches),
            ...(verified
              ? { verified: verified.counts, regenerated: verified.regenerated }
              : {}),
          },
        });
      }
      return { kind: "done", progress: progress("saved", saved, { tally }) };
    };

    const finish = async (tally: Tally): Promise<HandlerResult> => {
      const saved = await countDrafts(deps.db, { requestId, ownerId });
      if (!verifyEnabled) return complete(saved, tally);
      return complete(
        saved,
        tally,
        await requestStatusCounts(deps.db, { requestId, ownerId }),
      );
    };

    // Verifies the drafts of one batch (and regenerates a contradicted one, at most once per
    // batch), or answers with the defer that stops the step. `null`: the batch is verified.
    const verifyBatch = async (
      batch: BatchPlan,
      tally: Tally,
    ): Promise<HandlerResult | null> => {
      // A resumed verification shows as running again (a no-op unless queued or deferred).
      await setRequestStatus(deps.db, {
        requestId,
        ownerId,
        jobId: job.id,
        status: "running",
        from: ["queued", "deferred"],
        now: now(),
      });
      const outcome = await verifyRequest(
        { db: deps.db, createGateway: deps.createGateway, now },
        {
          ownerId,
          jobId: job.id,
          requestId,
          batchNo: batch.index + 1,
          maxRegenerations: MAX_REGENERATIONS_PER_BATCH,
          deadline: ctx.deadline,
          loadContext: async () => {
            const topic = await curriculum.getTopicInVersion(
              params.topicId,
              params.curriculumVersionId,
            );
            if (!topic) return null;
            // A material question is regenerated from the material only; gone means no replacement.
            const material = (await loadMaterial(topic.id, 1, batch.type)).pack;
            if (selection && !material) return null;
            return {
              topicId: topic.id,
              sourceRef: topic.sourceRef,
              curriculumVersionId: params.curriculumVersionId,
              pack: packFor(topic, material, batch),
              ...(material ? { material } : {}),
            };
          },
          dataClass: selection ? "C2" : "C0",
          requireCitations: selection !== null,
        },
      );
      if (outcome.kind !== "defer") return null;
      // Nobody waits until tomorrow for a top-up: it stays unchecked for the teacher to review.
      if (isTopUp(batch) && outcome.reason === "quota_daily") return null;
      const deferred = outcome.reason !== "time";
      if (deferred) {
        await setRequestStatus(deps.db, {
          requestId,
          ownerId,
          jobId: job.id,
          status: "deferred",
          from: ["running", "queued", "deferred"],
          now: now(),
        });
      }
      const messageKey =
        outcome.reason === "provider"
          ? "provider_rate_limited"
          : outcome.reason === "quota_daily" || outcome.reason === "quota_minute"
            ? outcome.reason
            : undefined;
      return {
        kind: "defer",
        runAfter: outcome.runAfter,
        progress: progress(
          deferred ? "deferred" : "waiting",
          await countDrafts(deps.db, { requestId, ownerId }),
          { batch, tally, ...(messageKey ? { messageKey } : {}) },
        ),
      };
    };

    // Batches written by an earlier step are verified first: a step that died after writing a
    // batch, or deferred its verification, finishes that before anything new is written.
    if (verifyEnabled) {
      const all = [...plan, ...(await topUps())];
      for (const batch of all.filter((candidate) => written.has(candidate.index + 1))) {
        const stop = await verifyBatch(batch, carried.tally);
        if (stop) return stop;
      }
    }

    const batch = next ?? (await pendingTopUp());
    if (!batch) return finish(carried.tally);
    const topUp = isTopUp(batch);

    if (ctx.deadline - now().getTime() < MIN_REMAINING_MS) {
      return waiting(batch);
    }

    await setRequestStatus(deps.db, {
      requestId,
      ownerId,
      jobId: job.id,
      status: "running",
      from: ["queued", "deferred"],
      now: now(),
    });

    const topic = await curriculum.getTopicInVersion(
      params.topicId,
      params.curriculumVersionId,
    );
    if (!topic) {
      // What the planned batches saved stands: a top-up is not worth failing the job.
      if (topUp) return finish(carried.tally);
      throw new PermanentJobError(
        "topic_not_found",
        "Topik untuk permintaan ini tidak ditemukan.",
      );
    }
    // The extra call repeats the batch's prompt, so it is told what is already written.
    const avoidStems = topUp
      ? await listDraftStems(deps.db, {
          requestId,
          ownerId,
          type: batch.type,
          first: batch.index - plan.length + 1,
        })
      : [];
    const stemTokens = estimateTokens(avoidStemsBlock(avoidStems));
    const loaded = await loadMaterial(
      topic.id,
      batch.count,
      batch.type,
      batch,
      stemTokens,
    );
    const material = loaded.pack;
    if (selection && !material) {
      if (topUp) return finish(carried.tally);
      throw loaded.unrelated
        ? new PermanentJobError(
            "material_unrelated",
            "Halaman materi yang dipilih tidak membahas topik ini.",
          )
        : new PermanentJobError(
            "material_unavailable",
            "Materi sumber tidak dapat dipakai.",
          );
    }
    const pack = { ...packFor(topic, material, batch), avoidStems };
    const promptVersion = generationPromptVersion(batch.type, pack);
    // What the batch may cost: its questions, its material, and (when it is verified) the one
    // regeneration it is allowed.
    const figures = pack.figures === true;
    const batchEstimate =
      estimateBatchTokens(batch.count, batch.type) +
      (verifyEnabled ? estimateBatchTokens(1, batch.type) : 0) +
      (batch.stimulusSet ? STIMULUS_OUTPUT_TOKENS : 0) +
      figureTokens(batch.count, figures) +
      (verifyEnabled ? figureTokens(1, figures) : 0) +
      loaded.tokens +
      stemTokens;

    // In its own short transaction, not the one that stays open over the model call.
    const defaults = await answerDefaultsFor(deps.db, ownerId, batch.type);

    const batchNo = batch.index + 1;
    // The version of a row that uses up the top-up; a call refused for now keeps the plain one.
    const callVersion = topUp ? topUpVersion(promptVersion, batchNo) : promptVersion;
    const claim = topUp
      ? {
          ownerId,
          id: await claimTopUp(deps.db, {
            ownerId,
            jobId: job.id,
            provider: PRIMARY_ROUTE.provider,
            model: PRIMARY_ROUTE.model,
            promptVersion: callVersion,
            createdAt: now(),
          }),
        }
      : null;

    const waitMs = lockWaitMs(ctx.deadline, now().getTime());
    let outcome: CallOutcome;
    try {
      outcome = await deps.db.transaction(async (rawTx): Promise<CallOutcome> => {
        const tx = rawTx as unknown as AnyDb;
        // Do not wait for the lock longer than the runner budget allows (lock_not_available, 55P03,
        // is handled below). The value is an integer computed here, never user input.
        await tx.execute(sql.raw(`set local lock_timeout = '${String(waitMs)}ms'`));
        // Serialises every call to this model across runners. The budget below is read after the
        // previous holder's commit, so it includes that holder's spend. Relies on READ COMMITTED.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`ai:${GENERATE_QUOTA.model}`}, 0))`,
        );
        await tx.execute(sql.raw("set local lock_timeout = 0"));
        // Undone with the transaction if the call dies, so the mark stays.
        if (claim) await releaseTopUp(tx, claim);

        // Another run (or a run whose lease expired) may have saved this batch while this one waited.
        const savedBatches = await finishedBatchNumbers(tx, { requestId, ownerId });
        if (savedBatches.includes(batchNo)) {
          return {
            kind: "already_saved",
            count: await countDrafts(tx, { requestId, ownerId }),
          };
        }

        // Waiting for the lock can take a while, so the time left is checked again before a call that
        // may last about a minute; the next step starts again from a fresh runner budget.
        if (ctx.deadline - now().getTime() < MIN_REMAINING_MS) return { kind: "wait" };

        const spends = await readRecentSpends(tx, GENERATE_QUOTA.model, now());
        const plan = planQuota({
          spends,
          estimate: batchEstimate,
          perDay: GENERATE_QUOTA.perDay,
          now: now(),
        });
        if (!plan.ok) {
          return {
            kind: "deferred",
            resumeAt: plan.error.resumeAt,
            messageKey: "quota_daily",
          };
        }

        const spent: AiUsage = { inputTokens: 0, outputTokens: 0 };
        const startedAt = now().getTime();
        let result;
        try {
          result = await generateBatchOf(
            batch.type,
            deps.createGateway(createGenerationBudget(spends, () => now().getTime())),
            pack,
            {
              maxOutputTokens: batchReservation(batch, pack.figures),
              onUsage: (usage) => {
                spent.inputTokens += usage.inputTokens;
                spent.outputTokens += usage.outputTokens;
                if (usage.cachedTokens !== undefined) {
                  spent.cachedTokens = (spent.cachedTokens ?? 0) + usage.cachedTokens;
                }
              },
            },
          );
        } catch (error) {
          // A refusal after a paid attempt means the repair did not fit the per-minute budget. The
          // job may be deferred for that once; a second time it fails the attempt instead of
          // regenerating from scratch again and again on the shared quota.
          const paid = spent.inputTokens + spent.outputTokens > 0;
          // A provider 429 is a wait, not a failure: defer without using an attempt, but only a
          // bounded number of times per job.
          if (error instanceof AiProviderError && error.kind === "rate_limited") {
            const earlier = await countProviderDeferrals(tx, { ownerId, jobId: job.id });
            const capped = earlier >= MAX_PROVIDER_DEFERRALS;
            await insertAiCall(tx, {
              ownerId,
              jobId: job.id,
              provider: PRIMARY_ROUTE.provider,
              model: PRIMARY_ROUTE.model,
              promptVersion: capped ? callVersion : promptVersion,
              usage: spent,
              latencyMs: now().getTime() - startedAt,
              outcome: "error",
              errorCode: capped ? "provider_busy" : "provider_rate_limited",
              createdAt: now(),
            });
            if (capped) return { kind: "failed", error };
            return {
              kind: "provider_limited",
              resumeAt: new Date(
                now().getTime() + providerRetryDelayMs(error.retryAfterMs),
              ),
            };
          }
          let failure = error;
          let errorCode = errorCodeOf(error);
          if (error instanceof AiQuotaError && paid) {
            // A top-up is never paid for twice.
            if (topUp || (await countRepairDeferrals(tx, { ownerId, jobId: job.id }))) {
              failure = new AiOutputError("Keluaran AI tidak valid setelah perbaikan.");
              errorCode = errorCodeOf(failure);
            } else {
              errorCode = "repair_deferred";
            }
          }
          // Record the attempt and commit it before the error leaves the transaction, so the tokens
          // that were spent still count against the budget.
          await insertAiCall(tx, {
            ownerId,
            jobId: job.id,
            provider: PRIMARY_ROUTE.provider,
            model: PRIMARY_ROUTE.model,
            promptVersion:
              failure instanceof AiQuotaError && !paid ? promptVersion : callVersion,
            usage: spent,
            latencyMs: now().getTime() - startedAt,
            outcome: "error",
            errorCode,
            createdAt: now(),
          });
          if (failure instanceof AiQuotaError) {
            const fresh = await readRecentSpends(tx, GENERATE_QUOTA.model, now());
            const again = planQuota({
              spends: fresh,
              estimate: batchEstimate,
              perDay: GENERATE_QUOTA.perDay,
              now: now(),
            });
            return {
              kind: "quota",
              resumeAt: again.ok
                ? new Date(now().getTime() + QUOTA_RETRY_MS)
                : again.error.resumeAt,
              messageKey: again.ok ? "quota_minute" : "quota_daily",
            };
          }
          return { kind: "failed", error: failure };
        }

        const latencyMs = now().getTime() - startedAt;
        // Every returned question is checked; the first `count` of the batch that pass are kept, so a
        // valid surplus question can fill the place of a rejected one. Rejected questions are not saved.
        const { stimulus } = result.value;
        // A set's questions depend on its figure: a wrong one refuses the whole set.
        const setFindings = stimulus
          ? stimulusFindings(stimulus, result.value.questions)
          : [];
        const checked = result.value.questions.map((generated, slot) => {
          const { question, rules } = fitNewQuestion(
            batch.type,
            generated,
            defaults,
            stimulus?.body_md,
          );
          return {
            question,
            rules,
            target: pack.levels?.[slot],
            findings: [
              ...refusingFindings(batch.type, question, {
                inSet: batch.stimulusSet,
                stimulusMd: stimulus?.body_md,
                rules,
              }),
              ...setFindings,
            ],
          };
        });
        const rejectedChecks = checked.filter((item) => item.findings.length > 0);
        const findingCounts = countOf(
          rejectedChecks.flatMap((item) => item.findings.map((finding) => finding.code)),
        );
        const figurePaths = countOf(result.value.unreadable ?? []);
        const kept = checked
          .filter((item) => item.findings.length === 0)
          .slice(0, batch.count);
        const levelMismatches = kept.filter(
          ({ question, target }) =>
            target && question.metadata.level && question.metadata.level !== target,
        ).length;
        const drafts = kept
          // The model puts the key first almost every time. Shuffled here, after the structural
          // checks and before anything is saved, because versions are immutable and verification
          // reads the saved version. Seeded by request and position in the request, so a retry
          // gives the same order.
          .map(({ question, target }, index) => {
            const level = question.metadata.level ?? target;
            return typeDef(batch.type).arrangeOptions(
              {
                ...question,
                // The student sorts out the extra information: nothing in the text points at it.
                stem_md: unmarkExtraInfo(question.stem_md),
                metadata: { ...question.metadata, level },
              },
              hashSeed(`${requestId}:${String(batch.start + index)}`),
            );
          });
        // A set is three questions or more: with fewer left, the whole call is tried again.
        const least = batch.stimulusSet ? Math.min(MIN_SET_SIZE, batch.count) : 1;
        if (drafts.length < least) {
          // The call succeeded and cost tokens, but nothing is usable: record the spend as an error
          // row (no drafts, no generation run) and let the runner retry.
          await insertAiCall(tx, {
            ownerId,
            jobId: job.id,
            provider: result.provider,
            model: result.model,
            promptVersion: callVersion,
            usage: spent,
            latencyMs,
            outcome: "error",
            errorCode: "structural_failed",
            createdAt: now(),
          });
          return {
            kind: "failed",
            error: new StructuralFailedError(
              rejectedChecks.length,
              findingCounts,
              figurePaths,
            ),
          };
        }
        // Material mode: each kept question's citations, checked against the passages it was given.
        // A question citing anything else is saved without them and regenerated once later.
        const materialSources = material
          ? drafts.map((draft) => {
              const citations = validateCitations(
                draft,
                material.passages.map((passage) => passage.id),
              );
              return citations.ok ? citationSources(material, citations.data) : null;
            })
          : undefined;
        // The drafts are written in a savepoint: if they cannot be saved, only they roll back and the
        // tokens already spent are still recorded below.
        try {
          await tx.transaction(async (savepoint) => {
            await persistDrafts(savepoint, {
              ownerId,
              requestId,
              topicId: topic.id,
              sourceRef: topic.sourceRef,
              grade: params.grade,
              difficulty: params.difficulty,
              run: {
                provider: result.provider,
                model: result.model,
                promptVersion,
                curriculumVersionId: params.curriculumVersionId,
                usage: spent,
                latencyMs,
              },
              type: batch.type,
              questions: drafts,
              answerRules: kept.map((item) => item.rules),
              ...(stimulus
                ? {
                    // After the checks, which read the table in the text: stored as a figure.
                    stimulus: liftMarkdownTable({
                      bodyMd: unmarkExtraInfo(stimulus.body_md),
                      figure: figureOf(stimulus),
                    }),
                  }
                : {}),
              batchNo,
              ...(materialSources ? { materialSources } : {}),
              now: now(),
            });
          });
        } catch {
          await insertAiCall(tx, {
            ownerId,
            jobId: job.id,
            provider: result.provider,
            model: result.model,
            promptVersion: callVersion,
            usage: spent,
            latencyMs,
            outcome: "error",
            errorCode: "persist_failed",
            createdAt: now(),
          });
          return { kind: "failed", error: new PersistFailedError() };
        }
        await insertAiCall(tx, {
          ownerId,
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          promptVersion: callVersion,
          usage: spent,
          latencyMs,
          outcome: "ok",
          createdAt: now(),
        });
        return {
          kind: "saved",
          count: drafts.length,
          durationMs: latencyMs,
          rejected: rejectedChecks.length,
          findings: findingCounts,
          figurePaths,
          levelMismatches,
        };
      });
    } catch (error) {
      if (pgCodeOf(error) === "55P03") {
        if (claim) await releaseTopUp(deps.db, claim);
        outcome = { kind: "wait" };
      } else if (topUp) {
        logger.error(
          { module: "generation", code: pgCodeOf(error) },
          "generate_batch: the top-up failed",
        );
        outcome = { kind: "failed", error };
      } else {
        throw error;
      }
    }

    // What follows a written batch: the rest of the request is written by the next step (due at
    // once; the model's per-minute budget decides when it really starts), or the request is complete.
    const afterBatch = async (tally: Tally): Promise<HandlerResult> => {
      const saved = await countDrafts(deps.db, { requestId, ownerId });
      const following = plan.at(batch.index + 1) ?? (await pendingTopUp());
      if (following) {
        return {
          kind: "defer",
          runAfter: now(),
          // A saved batch is a step that worked: a transient failure of an earlier batch must not
          // use up the retries of the later ones.
          resetAttempts: true,
          progress: progress("batch_saved", saved, { batch: following, tally }),
        };
      }
      return finish(tally);
    };

    // A top-up is given up, not waited for, when the wait is long.
    if (
      topUp &&
      (outcome.kind === "deferred" ||
        (outcome.kind === "quota" && outcome.messageKey === "quota_daily") ||
        (outcome.kind === "provider_limited" &&
          outcome.resumeAt.getTime() - now().getTime() > TOP_UP_MAX_WAIT_MS))
    ) {
      return finish(carried.tally);
    }

    const refusedTopUp = async (error: unknown): Promise<Tally> => {
      if (!(error instanceof StructuralFailedError)) return carried.tally;
      if (verifyEnabled) {
        await recordUsage(deps.db, {
          ownerId,
          event: "generation_drafts_saved",
          entityType: "generation_request",
          entityId: requestId,
          metadata: {
            requested: batch.count,
            returned: 0,
            rejected: error.rejected,
            findings: error.findings,
            ...pathMetadata(error.figurePaths),
          },
        });
      }
      return addTally(carried.tally, {
        rejected: error.rejected,
        findings: error.findings,
        levelMismatches: 0,
        durationMs: 0,
      });
    };

    switch (outcome.kind) {
      case "already_saved": {
        // Written by another run of this step: check it, then go on as after our own batch.
        if (verifyEnabled) {
          const stop = await verifyBatch(batch, carried.tally);
          if (stop) return stop;
        }
        return afterBatch(carried.tally);
      }
      case "wait":
        return waiting(batch);
      case "deferred":
      case "quota":
      case "provider_limited": {
        await setRequestStatus(deps.db, {
          requestId,
          ownerId,
          jobId: job.id,
          status: "deferred",
          from: ["running", "queued", "deferred"],
          now: now(),
        });
        const messageKey =
          outcome.kind === "provider_limited"
            ? "provider_rate_limited"
            : outcome.messageKey;
        return {
          kind: "defer",
          runAfter: outcome.resumeAt,
          progress: progress("deferred", savedAtStart, { batch, messageKey }),
        };
      }
      case "saved": {
        // The drafts are committed: audit them once (the existing-drafts re-run paths never reach here).
        await recordAudit(deps.db, {
          ownerId,
          action: AUDIT_DRAFTS_GENERATED,
          entityType: "generation_request",
          entityId: requestId,
          metadata: { returned: outcome.count, rejected: outcome.rejected },
        });
        const tally = addTally(carried.tally, {
          rejected: outcome.rejected,
          findings: outcome.findings,
          levelMismatches: outcome.levelMismatches,
          durationMs: outcome.durationMs,
        });
        if (verifyEnabled) {
          // Counts only, at save time: the completion event comes once, after the last batch.
          await recordUsage(deps.db, {
            ownerId,
            event: "generation_drafts_saved",
            entityType: "generation_request",
            entityId: requestId,
            durationMs: outcome.durationMs,
            metadata: {
              requested: batch.count,
              returned: outcome.count,
              rejected: outcome.rejected,
              findings: outcome.findings,
              ...pathMetadata(outcome.figurePaths),
              ...mismatchMetadata(outcome.levelMismatches),
            },
          });
          const stop = await verifyBatch(batch, tally);
          if (stop) return stop;
        }
        return afterBatch(tally);
      }
      case "failed": {
        // The request ends with what it has: a top-up never fails the job.
        if (topUp) return afterBatch(await refusedTopUp(outcome.error));
        if (outcome.error instanceof StructuralFailedError) throw outcome.error;
        if (outcome.error instanceof AiPolicyError) {
          throw new PermanentJobError(outcome.error.code, outcome.error.message);
        }
        // Provider and database messages are not shown or stored; the details are in ai_calls.
        if (outcome.error instanceof AiOutputError) {
          throw new RetryableJobError(
            "invalid_output",
            "Keluaran AI tidak valid setelah perbaikan.",
          );
        }
        if (outcome.error instanceof PersistFailedError) {
          throw new RetryableJobError(
            "persist_failed",
            "Draf soal tidak dapat disimpan.",
          );
        }
        if (
          outcome.error instanceof AiProviderError &&
          outcome.error.kind === "rate_limited"
        ) {
          throw new RetryableJobError(
            "provider_busy",
            "Layanan AI masih membatasi permintaan.",
          );
        }
        // A rejected key will be rejected again: fail now so the teacher is not left waiting on retries.
        if (
          outcome.error instanceof AiProviderError &&
          outcome.error.kind === "auth_failed"
        ) {
          throw new PermanentJobError(
            "provider_misconfigured",
            "Layanan AI belum diatur dengan benar.",
          );
        }
        throw new RetryableJobError(
          "provider_unavailable",
          "Layanan AI sedang tidak dapat dijangkau.",
        );
      }
    }
  }

  return async (ctx) => {
    const payload = payloadSchema.safeParse(ctx.job.payload);
    if (!payload.success) {
      throw new PermanentJobError(
        "request_not_found",
        "Permintaan pembuatan soal tidak ditemukan.",
      );
    }
    const requestId = payload.data.requestId;
    const lastAttempt = ctx.job.attempts + 1 >= ctx.job.maxAttempts;
    try {
      return await run(ctx, requestId);
    } catch (error) {
      // A payload that names no request of this job's own is not ours to mark as failed.
      const notOurs =
        error instanceof PermanentJobError && error.code === "request_not_found";
      if (!notOurs && (error instanceof PermanentJobError || lastAttempt)) {
        // Best effort: the runner records the job failure itself; this keeps the request in step.
        try {
          // Batches written before the failure stay: the teacher can review them.
          const kept = await countDrafts(deps.db, { requestId, ownerId: ctx.ownerId });
          await setRequestStatus(deps.db, {
            requestId,
            ownerId: ctx.ownerId,
            jobId: ctx.job.id,
            status: kept > 0 ? "partial" : "failed",
            from: ["queued", "running", "deferred"],
            now: now(),
          });
          await recordUsage(deps.db, {
            ownerId: ctx.ownerId,
            event: "generation_failed",
            entityType: "generation_request",
            entityId: requestId,
            metadata:
              error instanceof StructuralFailedError
                ? {
                    code: "structural_failed",
                    rejected: error.rejected,
                    findings: error.findings,
                    ...pathMetadata(error.figurePaths),
                  }
                : {
                    code:
                      error instanceof PermanentJobError ||
                      error instanceof RetryableJobError
                        ? error.code
                        : "system_error",
                  },
          });
        } catch {
          // Ignored: never hide the original error.
        }
      }
      if (error instanceof PermanentJobError || error instanceof RetryableJobError)
        throw error;
      // Never the message or parameters: a database error can carry both.
      logger.error(
        { module: "generation", code: pgCodeOf(error) },
        "generate_batch: step failed",
      );
      throw new RetryableJobError(
        "system_error",
        "Pembuatan soal gagal karena kesalahan sistem.",
      );
    }
  };
}
