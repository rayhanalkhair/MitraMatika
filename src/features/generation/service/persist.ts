import { and, count, desc, eq, inArray, like, sql } from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import type { AiUsage } from "@/lib/ai";
import type { Grade } from "@/lib/grades";
import {
  aiCalls,
  generationRequests,
  generationRuns,
  learningObjectives,
  questions,
  questionSources,
  questionVersions,
} from "@/lib/db/schema";
import type { AnswerRules } from "@/lib/answer-rules";
import { buildSearchText } from "@/lib/search/search-text";
import {
  typeDef,
  type BuiltQuestionType,
  type GeneratedQuestion,
  type StimulusContent,
} from "@/features/question-types";
import { insertMaterialSources, type MaterialSourceRow } from "./material-sources";
import { insertStimulus } from "./stimuli";

export type AnyDb = PgAsyncDatabase<PgQueryResultHKT, AnyRelations>;

export type RequestRow = typeof generationRequests.$inferSelect;

export type RequestStatus =
  "queued" | "running" | "succeeded" | "partial" | "failed" | "deferred" | "cancelled";

const TASK = "generate_questions";

/**
 * The request must belong to the job's owner AND be the request this job was created for; the
 * payload only carries an id, and the service connection does not enforce RLS.
 */
export async function loadRequest(
  db: AnyDb,
  input: { requestId: string; ownerId: string; jobId: string },
): Promise<RequestRow | null> {
  const row = (
    await db
      .select()
      .from(generationRequests)
      .where(
        and(
          eq(generationRequests.id, input.requestId),
          eq(generationRequests.ownerId, input.ownerId),
          eq(generationRequests.jobId, input.jobId),
        ),
      )
      .limit(1)
  ).at(0);
  return row ?? null;
}

export async function countDrafts(
  db: AnyDb,
  input: { requestId: string; ownerId: string },
): Promise<number> {
  const row = (
    await db
      .select({ n: count() })
      .from(questions)
      .where(
        and(
          eq(questions.generationRequestId, input.requestId),
          eq(questions.ownerId, input.ownerId),
        ),
      )
  ).at(0);
  return row?.n ?? 0;
}

// The batches (1-based, as stored in questions.batch_no) that already have drafts. A draft with no
// batch number was written before batching and is batch 1.
export async function finishedBatchNumbers(
  db: AnyDb,
  input: { requestId: string; ownerId: string },
): Promise<number[]> {
  const batchOf = sql<number>`coalesce(${questions.batchNo}, 1)`;
  const rows = await db
    .selectDistinct({ batchNo: batchOf })
    .from(questions)
    .where(
      and(
        eq(questions.generationRequestId, input.requestId),
        eq(questions.ownerId, input.ownerId),
      ),
    );
  return rows.map((row) => row.batchNo).sort((a, b) => a - b);
}

/** The batch and level of every draft of the request. */
export async function listDraftLevels(
  db: AnyDb,
  input: { requestId: string; ownerId: string },
): Promise<{ batchNo: number; level: string | null }[]> {
  return db
    .select({
      batchNo: sql<number>`coalesce(${questions.batchNo}, 1)`,
      level: questions.cognitiveLevel,
    })
    .from(questions)
    .where(
      and(
        eq(questions.generationRequestId, input.requestId),
        eq(questions.ownerId, input.ownerId),
      ),
    );
}

/**
 * The stems of the request's saved questions of one type, as the model last wrote them (a
 * teacher's edit is not sent back to it). Those of batch `first` come before the others.
 */
export async function listDraftStems(
  db: AnyDb,
  input: { requestId: string; ownerId: string; type: string; first: number },
): Promise<string[]> {
  const rows = await db
    .selectDistinctOn([questions.id], {
      stemMd: questionVersions.stemMd,
      batchNo: sql<number>`coalesce(${questions.batchNo}, 1)`,
    })
    .from(questions)
    .innerJoin(questionVersions, eq(questionVersions.questionId, questions.id))
    .where(
      and(
        eq(questions.generationRequestId, input.requestId),
        eq(questions.ownerId, input.ownerId),
        eq(questions.type, input.type),
        eq(questionVersions.ownerId, input.ownerId),
        eq(questionVersions.author, "ai"),
      ),
    )
    .orderBy(questions.id, desc(questionVersions.versionNo));
  const rank = (row: { batchNo: number }) => (row.batchNo === input.first ? 0 : 1);
  return rows.sort((a, b) => rank(a) - rank(b)).map((row) => row.stemMd);
}

// A top-up is written at most once. What remembers that is its ai_calls row, told apart by the end
// of its prompt version: a top-up that saved nothing leaves no draft behind.
export const topUpVersion = (promptVersion: string, batchNo: number) =>
  `${promptVersion}+top-up.${String(batchNo)}`;

export async function topUpTried(
  db: AnyDb,
  input: { ownerId: string; jobId: string; batchNo: number },
): Promise<boolean> {
  const row = (
    await db
      .select({ n: count() })
      .from(aiCalls)
      .where(
        and(
          eq(aiCalls.jobId, input.jobId),
          eq(aiCalls.ownerId, input.ownerId),
          like(aiCalls.promptVersion, topUpVersion("%", input.batchNo)),
        ),
      )
  ).at(0);
  return (row?.n ?? 0) > 0;
}

// Written before the call and outside its transaction, so a run that dies during the call leaves
// the mark. The call's own row replaces it.
export async function claimTopUp(
  db: AnyDb,
  input: {
    ownerId: string;
    jobId: string;
    provider: string;
    model: string;
    promptVersion: string;
    createdAt: Date;
  },
): Promise<string> {
  const [row] = await db
    .insert(aiCalls)
    .values({
      ...input,
      task: TASK,
      inputTokens: 0,
      outputTokens: 0,
      outcome: "error",
      errorCode: "top_up_interrupted",
    })
    .returning({ id: aiCalls.id });
  return row.id;
}

export async function releaseTopUp(
  db: AnyDb,
  input: { id: string; ownerId: string },
): Promise<void> {
  await db
    .delete(aiCalls)
    .where(and(eq(aiCalls.id, input.id), eq(aiCalls.ownerId, input.ownerId)));
}

// Earlier attempts of this job whose repair was refused by the per-minute budget after tokens had
// been spent (see generate-batch.ts).
export async function countRepairDeferrals(
  db: AnyDb,
  input: { ownerId: string; jobId: string },
): Promise<number> {
  const row = (
    await db
      .select({ n: count() })
      .from(aiCalls)
      .where(
        and(
          eq(aiCalls.jobId, input.jobId),
          eq(aiCalls.ownerId, input.ownerId),
          eq(aiCalls.errorCode, "repair_deferred"),
        ),
      )
  ).at(0);
  return row?.n ?? 0;
}

// Earlier attempts of this job that a provider 429 deferred (see generate-batch.ts).
export async function countProviderDeferrals(
  db: AnyDb,
  input: { ownerId: string; jobId: string },
): Promise<number> {
  const row = (
    await db
      .select({ n: count() })
      .from(aiCalls)
      .where(
        and(
          eq(aiCalls.jobId, input.jobId),
          eq(aiCalls.ownerId, input.ownerId),
          eq(aiCalls.errorCode, "provider_rate_limited"),
        ),
      )
  ).at(0);
  return row?.n ?? 0;
}

export async function setRequestStatus(
  db: AnyDb,
  input: {
    requestId: string;
    ownerId: string;
    status: RequestStatus;
    from?: RequestStatus[];
    // When given, only the request created for that job is touched.
    jobId?: string;
    now: Date;
  },
): Promise<void> {
  await db
    .update(generationRequests)
    .set({ status: input.status, updatedAt: input.now })
    .where(
      and(
        eq(generationRequests.id, input.requestId),
        eq(generationRequests.ownerId, input.ownerId),
        input.from ? inArray(generationRequests.status, input.from) : undefined,
        input.jobId ? eq(generationRequests.jobId, input.jobId) : undefined,
      ),
    );
}

export async function insertAiCall(
  db: AnyDb,
  input: {
    ownerId: string;
    jobId: string;
    provider: string;
    model: string;
    promptVersion: string;
    usage: AiUsage;
    latencyMs: number;
    outcome: "ok" | "error";
    errorCode?: string;
    createdAt: Date;
    task?: string;
  },
): Promise<void> {
  await db.insert(aiCalls).values({
    ownerId: input.ownerId,
    jobId: input.jobId,
    task: input.task ?? TASK,
    provider: input.provider,
    model: input.model,
    promptVersion: input.promptVersion,
    inputTokens: input.usage.inputTokens,
    outputTokens: input.usage.outputTokens,
    cachedTokens: input.usage.cachedTokens ?? null,
    latencyMs: input.latencyMs,
    outcome: input.outcome,
    errorCode: input.errorCode ?? null,
    createdAt: input.createdAt,
  });
}

// The TP codes of a topic: part of every question's search text.
export async function loadObjectiveCodes(db: AnyDb, topicId: string): Promise<string[]> {
  const rows = await db
    .select({ code: learningObjectives.code })
    .from(learningObjectives)
    .where(eq(learningObjectives.topicId, topicId))
    .orderBy(learningObjectives.code);
  return rows.map((row) => row.code);
}

export interface PersistDraftsInput {
  ownerId: string;
  requestId: string;
  topicId: string;
  // The topic's source reference, stored as the traceability anchor of each question.
  sourceRef: string;
  grade: Grade;
  // The teacher's choice; the model's own metadata.difficulty is not stored.
  difficulty: "mudah" | "sedang" | "sulit";
  run: {
    provider: string;
    model: string;
    promptVersion: string;
    curriculumVersionId: string;
    usage: AiUsage;
    latencyMs: number;
  };
  // The type of every question in `questions`; multiple choice when not given.
  type?: BuiltQuestionType;
  questions: GeneratedQuestion[];
  // Per question (same index), the rule its answer is judged by.
  answerRules?: (AnswerRules | null)[];
  // The questions are one stimulus set, in this order.
  stimulus?: StimulusContent;
  // The batch these drafts belong to, from 1 (questions.batch_no).
  batchNo?: number;
  // Material mode: per question (same index), its material citations, or null when its citations
  // were rejected: stored without any, so verification records the citation failure next to its
  // claim and cross-check results, and regenerates the question once.
  materialSources?: (MaterialSourceRow[] | null)[];
  now: Date;
}

/**
 * Writes one generation run and, per question, a draft, its first version and its curriculum
 * source. Call it inside a transaction: either everything is saved or nothing is. Statements are
 * ordered so the (deferrable) current_version_id link is set last.
 */
export async function persistDrafts(
  db: AnyDb,
  input: PersistDraftsInput,
): Promise<{ runId: string; questionIds: string[] }> {
  const [run] = await db
    .insert(generationRuns)
    .values({
      ownerId: input.ownerId,
      requestId: input.requestId,
      task: TASK,
      provider: input.run.provider,
      model: input.run.model,
      promptVersion: input.run.promptVersion,
      curriculumVersionId: input.run.curriculumVersionId,
      inputTokens: input.run.usage.inputTokens,
      outputTokens: input.run.usage.outputTokens,
      cachedTokens: input.run.usage.cachedTokens ?? null,
      latencyMs: input.run.latencyMs,
      outcome: "ok",
      createdAt: input.now,
    })
    .returning({ id: generationRuns.id });

  const objectiveCodes = await loadObjectiveCodes(db, input.topicId);
  const type = typeDef(input.type ?? "multiple_choice");
  const stimulusId = input.stimulus
    ? await insertStimulus(db, {
        ...input.stimulus,
        ownerId: input.ownerId,
        now: input.now,
      })
    : null;
  const questionIds: string[] = [];
  for (const [index, draft] of input.questions.entries()) {
    const [question] = await db
      .insert(questions)
      .values({
        ownerId: input.ownerId,
        status: "draft",
        origin: "generated",
        grade: input.grade,
        type: type.id,
        difficulty: input.difficulty,
        cognitiveLevel: draft.metadata.level ?? null,
        topicId: input.topicId,
        generationRequestId: input.requestId,
        ...(input.batchNo === undefined ? {} : { batchNo: input.batchNo }),
        ...(stimulusId === null ? {} : { setPosition: index + 1 }),
        createdAt: input.now,
        updatedAt: input.now,
      })
      .returning({ id: questions.id });

    const content = type.toVersion(draft);
    const [version] = await db
      .insert(questionVersions)
      .values({
        ownerId: input.ownerId,
        questionId: question.id,
        versionNo: 1,
        author: "ai",
        changeKind: "generated",
        difficulty: input.difficulty,
        ...content,
        sceneWords: draft.scene_words ?? null,
        stimulusId,
        answerRules: input.answerRules?.[index] ?? null,
        verificationStatus: "belum_dapat_diverifikasi",
        generationRunId: run.id,
        createdAt: input.now,
      })
      .returning({ id: questionVersions.id });

    await db.insert(questionSources).values({
      ownerId: input.ownerId,
      questionVersionId: version.id,
      kind: "curriculum",
      topicId: input.topicId,
      anchorLabel: input.sourceRef,
      excerpt: null,
      createdAt: input.now,
    });
    await insertMaterialSources(db, {
      ownerId: input.ownerId,
      versionId: version.id,
      rows: input.materialSources?.[index] ?? [],
      now: input.now,
    });

    await db
      .update(questions)
      .set({
        currentVersionId: version.id,
        searchText: buildSearchText({
          texts: type.searchText(content),
          objectiveCodes,
        }),
      })
      .where(and(eq(questions.id, question.id), eq(questions.ownerId, input.ownerId)));

    questionIds.push(question.id);
  }

  return { runId: run.id, questionIds };
}
