// Decorative pictures (D-053): asking for one, the `illustrate_question` job, and removing one.
//
// Versions are immutable and assessments pin them, so a picture change is a new version that keeps
// the content, the sources and the checks of the one before. A picture is never drawn for a
// question written from uploaded material: material text is class C2 and only Groq may receive it.
//
// Every statement runs on the service connection and names the owner.
import "server-only";
import { createHash } from "node:crypto";
import { and, asc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import {
  generationRequests,
  jobs,
  questions,
  questionSources,
  questionVersions,
  verificationRuns,
} from "@/lib/db/schema";
import { drawPicture, MAX_PICTURE_BYTES, picturesAvailable } from "@/lib/ai/illustration";
import {
  pictureKey,
  readPicture,
  type PictureSkips,
  type StoredPicture,
} from "@/lib/illustration";
import type { JobHandler, HandlerResult } from "@/lib/jobs/handler";
import { PermanentJobError } from "@/lib/jobs/handler";
import { createJobQueue } from "@/lib/jobs/queue";
import { logger } from "@/lib/logger";
import { shrinkPicture } from "@/lib/images/shrink-picture";
import { err, ok, type Result } from "@/lib/result";
import { sceneWordsFor } from "@/lib/scene-words";
import { assertAppStorageRoom, assertOwnerStorageRoom } from "@/lib/storage/app-total";
import type { ObjectStore } from "@/lib/storage/types";
import { ILLUSTRATE_JOB_TYPE, illustratePayloadSchema } from "../schema/illustrate-input";
import { REGENERATE_JOB_TYPE } from "../schema/regenerate-input";
import { illustrationPrompt } from "./illustration-prompt";
import {
  pictureAllowance,
  reservePicture,
  TEACHER_DAILY_PICTURES,
} from "./illustration-quota";
import type { AnyDb } from "./persist";

const ACTIVE = ["queued", "running", "deferred"];
/** Below a generation, so pictures never hold up anyone's questions. */
const PRIORITY = -1;
const MAX_ATTEMPTS = 2;

export type PictureRefusal =
  | "unavailable"
  | "notFound"
  | "trashed"
  | "notReady"
  | "material"
  | "noScene"
  // Adding over a picture, replacing none, or replacing one of a question saved to the bank.
  | "hasPicture"
  | "noPicture"
  | "saved"
  // The app-wide daily cap is used up (no number), or the teacher's own.
  | "appLimit"
  | { limit: number };

interface Availability {
  /** Whether pictures are offered; the configured feature by default. */
  available?: () => boolean;
}

/** The unfinished picture jobs of this owner. */
async function pendingJobs(db: AnyDb, ownerId: string) {
  return db
    .select({ id: jobs.id, questionId: sql<string>`${jobs.payload}->>'questionId'` })
    .from(jobs)
    .where(
      and(
        eq(jobs.ownerId, ownerId),
        eq(jobs.type, ILLUSTRATE_JOB_TYPE),
        inArray(jobs.status, ACTIVE),
      ),
    );
}

/** The questions of this owner whose picture is still being drawn, each with its job. */
export async function questionsAwaitingPicture(
  db: AnyDb,
  ownerId: string,
): Promise<Map<string, string>> {
  return new Map((await pendingJobs(db, ownerId)).map((job) => [job.questionId, job.id]));
}

/** The question and its current version, the row locked when `lock` is set. */
async function loadTarget(
  db: AnyDb,
  input: { ownerId: string; questionId: string; lock?: boolean },
) {
  const { ownerId, questionId } = input;
  const query = db
    .select()
    .from(questions)
    .where(and(eq(questions.id, questionId), eq(questions.ownerId, ownerId)))
    .limit(1);
  const question = (await (input.lock ? query.for("update") : query)).at(0);
  if (!question?.currentVersionId) return null;
  const version = (
    await db
      .select()
      .from(questionVersions)
      .where(
        and(
          eq(questionVersions.id, question.currentVersionId),
          eq(questionVersions.ownerId, ownerId),
        ),
      )
      .limit(1)
  ).at(0);
  return version ? { question, version } : null;
}

type Target = NonNullable<Awaited<ReturnType<typeof loadTarget>>>;

/**
 * Of these questions, the ones a picture may be drawn for: written from the curriculum. The
 * request's own mode decides, since a material question whose citations failed has no material
 * source row. No request, or a material citation on any version, refuses too.
 */
export async function questionsFromCurriculum(
  db: AnyDb,
  ownerId: string,
  questionIds: string[],
): Promise<Set<string>> {
  if (questionIds.length === 0) return new Set();
  const topic = await db
    .select({ id: questions.id })
    .from(questions)
    .innerJoin(
      generationRequests,
      and(
        eq(generationRequests.id, questions.generationRequestId),
        eq(generationRequests.ownerId, questions.ownerId),
      ),
    )
    .where(
      and(
        eq(questions.ownerId, ownerId),
        inArray(questions.id, questionIds),
        eq(generationRequests.mode, "topic"),
      ),
    );
  const cited = await db
    .selectDistinct({ id: questionVersions.questionId })
    .from(questionSources)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, questionSources.questionVersionId),
        eq(questionVersions.ownerId, questionSources.ownerId),
      ),
    )
    .where(
      and(
        eq(questionSources.ownerId, ownerId),
        eq(questionSources.kind, "material"),
        inArray(questionVersions.questionId, questionIds),
      ),
    );
  const refused = new Set(cited.map((row) => row.id));
  return new Set(topic.map((row) => row.id).filter((id) => !refused.has(id)));
}

const mayDraw = async (db: AnyDb, ownerId: string, questionId: string) =>
  (await questionsFromCurriculum(db, ownerId, [questionId])).has(questionId);

/** The pipeline or a regeneration may still replace the current version. */
async function beingWritten(db: AnyDb, ownerId: string, question: Target["question"]) {
  if (question.generationRequestId) {
    const job = (
      await db
        .select({ status: jobs.status })
        .from(generationRequests)
        .innerJoin(
          jobs,
          and(eq(jobs.id, generationRequests.jobId), eq(jobs.ownerId, ownerId)),
        )
        .where(
          and(
            eq(generationRequests.id, question.generationRequestId),
            eq(generationRequests.ownerId, ownerId),
          ),
        )
        .limit(1)
    ).at(0);
    if (job && ACTIVE.includes(job.status)) return true;
  }
  const regeneration = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.ownerId, ownerId),
        eq(jobs.type, REGENERATE_JOB_TYPE),
        inArray(jobs.status, ACTIVE),
        sql`${jobs.payload}->>'questionId' = ${question.id}`,
      ),
    )
    .limit(1);
  return regeneration.length > 0;
}

const lockOwner = (tx: AnyDb, ownerId: string) =>
  tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`generation_request:${ownerId}`}, 0))`,
  );

/** Adds to what the review page says was skipped of the request's pictures. */
async function noteSkip(
  db: AnyDb,
  ownerId: string,
  requestId: string,
  skip: PictureSkips,
): Promise<void> {
  // As text first: postgres.js would JSON-encode the string again if it were bound as jsonb.
  await db
    .update(generationRequests)
    .set({
      // A note that is not an object cannot be added to, so it starts over.
      pictureSkips: sql`case when jsonb_typeof(${generationRequests.pictureSkips}) = 'object' then ${generationRequests.pictureSkips} else '{}'::jsonb end || ${JSON.stringify(skip)}::text::jsonb`,
    })
    .where(
      and(eq(generationRequests.id, requestId), eq(generationRequests.ownerId, ownerId)),
    );
}

/** In the bank as it stands: the approval is of this very version. */
const savedToBank = (question: Target["question"], versionId: string) =>
  question.bankedAt !== null &&
  question.status === "approved" &&
  question.approvedVersionId === versionId;

/**
 * Queues a picture for one of the teacher's questions; a pending one is handed back. A picture is
 * only added where there is none: `replace` is the one way over an existing one, and never for a
 * question saved to the bank. A refusal queues nothing, so nothing is charged.
 */
export async function requestPicture(
  db: AnyDb,
  input: {
    ownerId: string;
    questionId: string;
    now: Date;
    replace?: boolean;
  } & Availability,
): Promise<Result<{ jobId: string }, PictureRefusal>> {
  const { ownerId, questionId, now } = input;
  if (!(input.available ?? picturesAvailable)()) return err("unavailable");
  return db.transaction(
    async (rawTx): Promise<Result<{ jobId: string }, PictureRefusal>> => {
      const tx = rawTx as unknown as AnyDb;
      // Relies on READ COMMITTED, as a regeneration request does.
      await lockOwner(tx, ownerId);
      const target = await loadTarget(tx, { ownerId, questionId });
      if (!target) return err("notFound");
      const { question, version } = target;
      if (question.deletedAt !== null) return err("trashed");
      const pictured = version.illustration !== null;
      if (!input.replace && pictured) return err("hasPicture");
      if (input.replace) {
        if (!pictured) return err("noPicture");
        if (savedToBank(question, version.id)) return err("saved");
      }
      const pending = await pendingJobs(tx, ownerId);
      const own = pending.find((job) => job.questionId === questionId);
      if (own) return ok({ jobId: own.id });
      if (await beingWritten(tx, ownerId, question)) return err("notReady");
      if (!(await mayDraw(tx, ownerId, questionId))) return err("material");
      if (sceneWordsFor(version).length === 0) return err("noScene");
      const allowance = await pictureAllowance(tx, { ownerId, now });
      if (allowance.left - pending.length <= 0) {
        return allowance.cap === "app"
          ? err("appLimit")
          : err({ limit: TEACHER_DAILY_PICTURES });
      }
      const job = await createJobQueue(tx, () => now).enqueue({
        ownerId,
        type: ILLUSTRATE_JOB_TYPE,
        payload: {
          questionId,
          versionId: version.id,
          origin: "teacher",
          ...(input.replace ? { replace: true } : {}),
        },
        priority: PRIORITY,
        maxAttempts: MAX_ATTEMPTS,
      });
      return ok({ jobId: job.id });
    },
  );
}

/**
 * Queues pictures for the drafts of a finished request that has a story and no figure of its own,
 * as far as today's cap goes. Running it again queues nothing for a question already queued.
 */
export async function enqueueRequestPictures(
  db: AnyDb,
  input: { ownerId: string; requestId: string; now: Date } & Availability,
): Promise<number> {
  const { ownerId, requestId, now } = input;
  const available = (input.available ?? picturesAvailable)();
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as AnyDb;
    await lockOwner(tx, ownerId);
    const candidates = await tx
      .select({
        status: questions.status,
        questionId: questions.id,
        versionId: questionVersions.id,
        stemMd: questionVersions.stemMd,
        sceneWords: questionVersions.sceneWords,
      })
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .where(
        and(
          eq(questions.ownerId, ownerId),
          eq(questions.generationRequestId, requestId),
          // A rejected question needs no picture and no note.
          inArray(questions.status, ["draft", "approved"]),
          isNull(questions.deletedAt),
          // A question with a drawn figure, or in a set, has its picture already.
          isNull(questionVersions.figure),
          isNull(questionVersions.stimulusId),
          isNull(questionVersions.illustration),
        ),
      )
      .orderBy(
        asc(questions.createdAt),
        asc(questions.batchNo),
        asc(questions.setPosition),
        asc(questions.id),
      );
    const pending = await pendingJobs(tx, ownerId);
    const allowed = await questionsFromCurriculum(
      tx,
      ownerId,
      candidates.map((candidate) => candidate.questionId),
    );
    const open = candidates.filter(
      (candidate) =>
        !pending.some((job) => job.questionId === candidate.questionId) &&
        allowed.has(candidate.questionId),
    );
    const drawable = open.filter((candidate) => sceneWordsFor(candidate).length > 0);
    // The drafts that would get a picture, were nothing in the way.
    const wanted = drawable.filter((candidate) => candidate.status === "draft");
    const passedOver: PictureSkips = {
      ...(drawable.length < open.length ? { noScene: true as const } : {}),
      ...(wanted.length < drawable.length ? { decided: true as const } : {}),
    };
    if (Object.keys(passedOver).length > 0) {
      await noteSkip(tx, ownerId, requestId, passedOver);
    }
    if (wanted.length === 0) return 0;
    if (!available) {
      await noteSkip(tx, ownerId, requestId, { unavailable: true });
      return 0;
    }
    const allowance = await pictureAllowance(tx, { ownerId, now });
    const taken = wanted.slice(0, Math.max(0, allowance.left - pending.length));
    for (const draft of taken) {
      await createJobQueue(tx, () => now).enqueue({
        ownerId,
        type: ILLUSTRATE_JOB_TYPE,
        payload: {
          questionId: draft.questionId,
          versionId: draft.versionId,
          origin: "request",
        },
        priority: PRIORITY,
        maxAttempts: MAX_ATTEMPTS,
      });
    }
    if (taken.length < wanted.length) {
      await noteSkip(
        tx,
        ownerId,
        requestId,
        allowance.cap === "app" ? { appFull: true } : { limit: TEACHER_DAILY_PICTURES },
      );
    }
    return taken.length;
  });
}

/**
 * Inside a transaction that holds the question's row lock: the next version, equal to the current
 * one but for its picture, made current. An approval never carries to changed content unless the
 * question is in the bank (the rule an edit follows).
 */
async function writePictureVersion(
  tx: AnyDb,
  target: Target,
  picture: StoredPicture | null,
  now: Date,
): Promise<string> {
  const { question, version } = target;
  const ownerId = question.ownerId;
  const [latest] = await tx
    .select({ no: max(questionVersions.versionNo) })
    .from(questionVersions)
    .where(
      and(
        eq(questionVersions.questionId, question.id),
        eq(questionVersions.ownerId, ownerId),
      ),
    );
  const [next] = await tx
    .insert(questionVersions)
    .values({
      ...version,
      id: undefined,
      versionNo: (latest.no ?? version.versionNo) + 1,
      author: "teacher",
      changeKind: "illustrated",
      illustration: picture,
      createdAt: now,
    })
    .returning({ id: questionVersions.id });

  const sources = await tx
    .select()
    .from(questionSources)
    .where(
      and(
        eq(questionSources.questionVersionId, version.id),
        eq(questionSources.ownerId, ownerId),
      ),
    );
  if (sources.length > 0) {
    await tx
      .insert(questionSources)
      .values(
        sources.map((row) => ({ ...row, id: undefined, questionVersionId: next.id })),
      );
  }
  // The content is the same, so its checks come along, in their own order.
  const runs = await tx
    .select()
    .from(verificationRuns)
    .where(
      and(
        eq(verificationRuns.questionVersionId, version.id),
        eq(verificationRuns.ownerId, ownerId),
      ),
    )
    .orderBy(asc(verificationRuns.createdAt), asc(verificationRuns.id));
  if (runs.length > 0) {
    await tx
      .insert(verificationRuns)
      .values(runs.map((row) => ({ ...row, id: undefined, questionVersionId: next.id })));
  }

  const approved =
    question.status === "approved" && question.approvedVersionId === version.id;
  const override = question.approvalOverride as {
    versionId?: unknown;
    earlier?: string[];
  } | null;
  const approval = !approved
    ? {}
    : question.bankedAt !== null
      ? {
          approvedVersionId: next.id,
          // The teacher's note was about the text and the key, which stay. The earlier version
          // keeps it too: an assessment may hold that one.
          ...(override?.versionId === version.id
            ? {
                approvalOverride: {
                  ...override,
                  versionId: next.id,
                  earlier: [...(override.earlier ?? []), version.id],
                },
              }
            : {}),
        }
      : {
          status: "draft",
          approvedVersionId: null,
          approvedAt: null,
          approvalOverride: null,
        };
  await tx
    .update(questions)
    .set({
      ...approval,
      currentVersionId: next.id,
      rowVersion: sql`${questions.rowVersion} + 1`,
      updatedAt: now,
    })
    .where(and(eq(questions.id, question.id), eq(questions.ownerId, ownerId)));
  return next.id;
}

export async function removePicture(
  db: AnyDb,
  input: { ownerId: string; questionId: string; expectedRowVersion: number; now: Date },
): Promise<
  Result<
    { versionId: string },
    "notFound" | "trashed" | "notReady" | "stale" | "noPicture"
  >
> {
  const { ownerId, questionId, now } = input;
  return db.transaction(async (rawTx) => {
    const tx = rawTx as unknown as AnyDb;
    const target = await loadTarget(tx, { ownerId, questionId, lock: true });
    if (!target) return err("notFound" as const);
    if (target.question.deletedAt !== null) return err("trashed" as const);
    if (await beingWritten(tx, ownerId, target.question)) {
      return err("notReady" as const);
    }
    if (target.question.rowVersion !== input.expectedRowVersion) {
      return err("stale" as const);
    }
    if (!readPicture(target.version.illustration)) return err("noPicture" as const);
    return ok({ versionId: await writePictureVersion(tx, target, null, now) });
  });
}

export interface IllustrateDeps extends Availability {
  db: AnyDb;
  getStore: () => ObjectStore;
  draw?: typeof drawPicture;
  /** The picture at its display size; the original when the resize fails. */
  shrink?: typeof shrinkPicture;
  now?: () => Date;
}

const finished = (step: string, extra: { limit?: number } = {}): HandlerResult => ({
  kind: "done",
  progress: { step, done: step === "saved" ? 1 : 0, total: 1, ...extra },
});

/**
 * Job handler for `illustrate_question`. Every expected refusal (off, over a cap, the provider
 * saying no) ends the job as done, naming why in its step: a missing picture is not a failure.
 */
export function createIllustrateHandler(deps: IllustrateDeps): JobHandler {
  const draw = deps.draw ?? drawPicture;
  const shrink = deps.shrink ?? shrinkPicture;
  const clock = deps.now ?? (() => new Date());
  return async (ctx) => {
    const payload = illustratePayloadSchema.safeParse(ctx.job.payload);
    if (!payload.success) {
      throw new PermanentJobError("illustrate_invalid", "Permintaan gambar tidak valid.");
    }
    const { questionId, versionId, origin, replace } = payload.data;
    const { db } = deps;
    const ownerId = ctx.ownerId;

    // Whether this question may still take the picture asked for.
    const stillWanted = async (tx: AnyDb, lock: boolean) => {
      const target = await loadTarget(tx, { ownerId, questionId, lock });
      if (target?.question.deletedAt !== null) return null;
      if (target.version.id !== versionId) return null;
      // Asked for with the request: never changes what the teacher already decided on.
      if (origin === "request" && target.question.status !== "draft") {
        if (target.question.status === "approved") {
          const requestId = target.question.generationRequestId;
          if (requestId) await noteSkip(tx, ownerId, requestId, { decided: true });
        }
        return null;
      }
      // Saved to the bank since it was asked: a saved question's picture is not replaced.
      if (replace && savedToBank(target.question, versionId)) return null;
      if (!(await mayDraw(tx, ownerId, questionId))) return null;
      return target;
    };

    const target = await stillWanted(db, false);
    if (!target) return finished("skipped");
    // Only a picture asked for with a request is noted there: the card reports the others.
    const requestId = origin === "request" ? target.question.generationRequestId : null;
    const skip = async (note: PictureSkips) => {
      if (requestId) await noteSkip(db, ownerId, requestId, note);
    };
    const unavailable = async (step: "unavailable" | "storage" | "failed") => {
      await skip({ unavailable: true });
      return finished(step);
    };
    if (!(deps.available ?? picturesAvailable)()) return unavailable("unavailable");
    // Listed words only: nothing the question says reaches the provider.
    const words = sceneWordsFor(target.version);
    const prompt = illustrationPrompt(words);
    if (prompt === null) return finished("skipped");

    const store = deps.getStore();
    // Room for the largest picture, checked before anything is spent.
    const own = await assertOwnerStorageRoom(db, {
      ownerId,
      extraBytes: MAX_PICTURE_BYTES,
      now: clock(),
    });
    if (!own.ok) return unavailable("storage");
    const room = await assertAppStorageRoom(db, MAX_PICTURE_BYTES, "illustration");
    if (!room.ok) return unavailable("storage");
    const reserved = await reservePicture(db, {
      ownerId,
      jobId: ctx.job.id,
      now: clock(),
    });
    if (!reserved.ok) {
      if (reserved.error === "app") {
        await skip({ appFull: true });
        return finished("appLimit");
      }
      await skip({ limit: TEACHER_DAILY_PICTURES });
      return finished("limit", { limit: TEACHER_DAILY_PICTURES });
    }

    const drawn = await draw(prompt);
    if (!drawn.ok) {
      return unavailable(drawn.error === "unavailable" ? "unavailable" : "failed");
    }

    const { bytes, contentType, width, height } = await shrink(drawn.data);
    const key = pictureKey(ownerId, questionId, ctx.job.id, contentType);
    // Whatever stops the save (a changed question, a database error), the object goes.
    let saved = false;
    try {
      await store.put(key, bytes, contentType);
      saved = await db.transaction(async (rawTx) => {
        const tx = rawTx as unknown as AnyDb;
        const current = await stillWanted(tx, true);
        if (!current) return false;
        await writePictureVersion(
          tx,
          current,
          {
            key,
            contentType,
            width,
            height,
            bytes: bytes.byteLength,
            alt: `Gambar ilustrasi: ${words.join(", ")}`,
            promptHash: createHash("sha256").update(prompt).digest("hex").slice(0, 16),
          },
          clock(),
        );
        return true;
      });
    } catch (error) {
      // The last try: the teacher is told rather than left waiting for a picture.
      if (ctx.job.attempts + 1 >= ctx.job.maxAttempts) await skip({ unavailable: true });
      throw error;
    } finally {
      if (!saved) await discard(db, store, { ownerId, questionId, key });
    }
    return finished(saved ? "saved" : "skipped");
  };
}

/** Removes an object that no version names (a run that overlapped this one may have kept it). */
async function discard(
  db: AnyDb,
  store: ObjectStore,
  input: { ownerId: string; questionId: string; key: string },
): Promise<void> {
  try {
    const named = await db
      .select({ id: questionVersions.id })
      .from(questionVersions)
      .where(
        and(
          eq(questionVersions.ownerId, input.ownerId),
          sql`${questionVersions.illustration}->>'key' = ${input.key}`,
        ),
      )
      .limit(1);
    if (named.length === 0) await store.delete(input.key);
  } catch (error) {
    logger.error(
      {
        module: "illustration",
        questionId: input.questionId,
        errorName: error instanceof Error ? error.name : "unknown",
      },
      "illustration: could not remove an unused picture",
    );
  }
}
