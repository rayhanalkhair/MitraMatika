// question_versions is immutable (trigger in drizzle/0002), so verification state lives in
// verification_runs; the status of a version is that of its latest real (non-marker) run.
import { readFigure, type FigureSpec } from "@/features/figures/spec";
import { and, asc, eq, inArray, isNotNull, isNull, or, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import type { AiUsage } from "@/lib/ai";
import {
  generationRuns,
  questions,
  questionSources,
  questionVersions,
  stimuli,
  verificationRuns,
} from "@/lib/db/schema";
import type { QuestionStatus } from "@/features/verification";
import { buildSearchText } from "@/lib/search/search-text";
import { loadObjectiveCodes, type AnyDb } from "./persist";
import {
  typeDef,
  type BuiltQuestionType,
  type GeneratedQuestion,
  type StimulusContent,
} from "@/features/question-types";
import { parseAnswerRules, type AnswerRules } from "@/lib/answer-rules";
import type { CognitiveLevel } from "@/lib/question-types";
import { PIPELINE_TYPES } from "./pipeline-type";
import { fromDbStatus, isRegenerationMarker, toDbStatus } from "./verification-status";
import {
  DELETED_MATERIAL_ANCHOR,
  insertMaterialSources,
  type MaterialSourceRow,
} from "./material-sources";

const TASK = "generate_questions";

export interface StoredRun {
  status: string;
  checks: unknown;
  crossCheck: unknown;
}

export interface CurrentVersion {
  questionId: string;
  versionId: string;
  versionNo: number;
  type: BuiltQuestionType;
  // The type's own data (accepted forms, the hitungan flag).
  parts: unknown;
  // The question's thinking level: a regeneration is written for it.
  cognitiveLevel: CognitiveLevel | null;
  stemMd: string;
  // Its figure, or null: the second solve reads it as words, a regeneration may draw a new one.
  figure: FigureSpec | null;
  // The stimulus of the set it belongs to, or null: the solver and a regeneration read it.
  stimulus: StimulusContent | null;
  options: { label: string; text_md: string }[];
  // `correctLabel` only on a type with options.
  answer: { display_md: string; machine: string; correctLabel?: string };
  claims: unknown;
  // Null for a version without a rule, or one that cannot be read.
  answerRules: AnswerRules | null;
  // Effective status: that of the latest real run, or the column's creation value before any run.
  status: string;
  // The latest real verification run of this version (a regeneration marker is not one).
  run: StoredRun | null;
  // A regeneration of this version was attempted and recorded as failed.
  regenerationRecorded: boolean;
  // Its real material citations (rows citing a page): 0 for a material question whose citations
  // were rejected or whose material was gone, and for every topic question.
  materialSources: number;
  // It was written after its material was deleted (the placeholder source).
  materialGone: boolean;
}

// The current version of every question of one request, with the verification state it is in.
// Both filters name the owner: the service connection does not enforce RLS.
export async function listCurrentVersions(
  db: AnyDb,
  input: {
    requestId: string;
    ownerId: string;
    // Only this batch (from 1); a draft with no batch number is batch 1.
    batchNo?: number;
  },
): Promise<CurrentVersion[]> {
  const inRequest = eq(questions.generationRequestId, input.requestId);
  const inBatch =
    input.batchNo === undefined
      ? undefined
      : input.batchNo === 1
        ? or(eq(questions.batchNo, 1), isNull(questions.batchNo))
        : eq(questions.batchNo, input.batchNo);
  return currentVersionsWhere(
    db,
    input.ownerId,
    inBatch ? (and(inRequest, inBatch) ?? inRequest) : inRequest,
  );
}

// The current version of one question (owner-filtered), or undefined.
export async function loadCurrentVersion(
  db: AnyDb,
  input: { questionId: string; ownerId: string },
): Promise<CurrentVersion | undefined> {
  return (
    await currentVersionsWhere(db, input.ownerId, eq(questions.id, input.questionId))
  ).at(0);
}

async function currentVersionsWhere(
  db: AnyDb,
  ownerId: string,
  where: SQL,
): Promise<CurrentVersion[]> {
  const rows = await db
    .select({
      questionId: questions.id,
      type: questions.type,
      parts: questionVersions.parts,
      cognitiveLevel: questions.cognitiveLevel,
      versionId: questionVersions.id,
      versionNo: questionVersions.versionNo,
      stemMd: questionVersions.stemMd,
      figure: questionVersions.figure,
      stimulusId: stimuli.id,
      stimulusBodyMd: stimuli.bodyMd,
      stimulusFigure: stimuli.figure,
      options: questionVersions.options,
      answer: questionVersions.answer,
      claims: questionVersions.verificationClaims,
      answerRules: questionVersions.answerRules,
      status: questionVersions.verificationStatus,
    })
    .from(questions)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, questions.currentVersionId),
        eq(questionVersions.ownerId, questions.ownerId),
      ),
    )
    .leftJoin(
      stimuli,
      and(
        eq(stimuli.id, questionVersions.stimulusId),
        eq(stimuli.ownerId, questions.ownerId),
      ),
    )
    .where(
      and(where, eq(questions.ownerId, ownerId), inArray(questions.type, PIPELINE_TYPES)),
    )
    .orderBy(asc(questions.createdAt), asc(questions.id));
  if (rows.length === 0) return [];

  const runs = await db
    .select({
      versionId: verificationRuns.questionVersionId,
      status: verificationRuns.status,
      checks: verificationRuns.checks,
      crossCheck: verificationRuns.crossCheck,
    })
    .from(verificationRuns)
    .where(
      and(
        eq(verificationRuns.ownerId, ownerId),
        inArray(
          verificationRuns.questionVersionId,
          rows.map((row) => row.versionId),
        ),
      ),
    )
    .orderBy(asc(verificationRuns.createdAt), asc(verificationRuns.id));

  const cited = await db
    .select({
      versionId: questionSources.questionVersionId,
      anchorLabel: questionSources.anchorLabel,
    })
    .from(questionSources)
    .where(
      and(
        eq(questionSources.ownerId, ownerId),
        eq(questionSources.kind, "material"),
        // Only real citations: a cited page. The "material deleted" placeholder cites none.
        isNotNull(questionSources.materialPageId),
        inArray(
          questionSources.questionVersionId,
          rows.map((row) => row.versionId),
        ),
      ),
    );

  // Versions written after their material was deleted carry the placeholder source.
  const placeholders = await db
    .select({ versionId: questionSources.questionVersionId })
    .from(questionSources)
    .where(
      and(
        eq(questionSources.ownerId, ownerId),
        eq(questionSources.kind, "material"),
        eq(questionSources.anchorLabel, DELETED_MATERIAL_ANCHOR),
        isNull(questionSources.materialId),
        inArray(
          questionSources.questionVersionId,
          rows.map((row) => row.versionId),
        ),
      ),
    );

  return rows.map((row) => {
    const own = runs.filter((run) => run.versionId === row.versionId);
    const real = own.filter((run) => !isRegenerationMarker(run.crossCheck));
    const latest = real.at(-1);
    return {
      questionId: row.questionId,
      // The query keeps pipeline types only.
      type: row.type as BuiltQuestionType,
      parts: row.parts,
      versionId: row.versionId,
      versionNo: row.versionNo,
      cognitiveLevel: row.cognitiveLevel as CognitiveLevel | null,
      stemMd: row.stemMd,
      figure: readFigure(row.figure),
      stimulus:
        row.stimulusId === null
          ? null
          : {
              bodyMd: row.stimulusBodyMd ?? "",
              figure: readFigure(row.stimulusFigure),
            },
      options: row.options as CurrentVersion["options"],
      answer: row.answer as CurrentVersion["answer"],
      claims: row.claims,
      answerRules: parseAnswerRules(row.answerRules),
      status: fromDbStatus(latest ? latest.status : row.status),
      run: latest
        ? {
            status: fromDbStatus(latest.status),
            checks: latest.checks,
            crossCheck: latest.crossCheck,
          }
        : null,
      regenerationRecorded: own.some((run) => isRegenerationMarker(run.crossCheck)),
      materialSources: cited.filter((source) => source.versionId === row.versionId)
        .length,
      materialGone: placeholders.some((source) => source.versionId === row.versionId),
    };
  });
}

export async function insertVerificationRun(
  db: AnyDb,
  input: {
    ownerId: string;
    versionId: string;
    verifierVersion: string;
    status: QuestionStatus;
    checks: unknown;
    crossCheck: unknown;
    now: Date;
  },
): Promise<void> {
  await db.insert(verificationRuns).values({
    ownerId: input.ownerId,
    questionVersionId: input.versionId,
    verifierVersion: input.verifierVersion,
    status: toDbStatus(input.status),
    checks: input.checks,
    crossCheck: input.crossCheck,
    createdAt: input.now,
  });
}

// A regeneration was tried and produced no usable version. Recorded as a verification-history row
// so that "once" survives a re-run (no schema change): it carries no checks and the same status.
export async function insertRegenerationMarker(
  db: AnyDb,
  input: { ownerId: string; versionId: string; now: Date },
): Promise<void> {
  await db.insert(verificationRuns).values({
    ownerId: input.ownerId,
    questionVersionId: input.versionId,
    verifierVersion: "regeneration",
    status: "ketidaksesuaian",
    checks: [],
    crossCheck: { regeneration: "failed" },
    createdAt: input.now,
  });
}

export interface PersistRegeneratedInput {
  ownerId: string;
  // The generation run hangs off a request; a question with none gets a version without a run.
  requestId: string | null;
  questionId: string;
  topicId: string;
  sourceRef: string;
  run: {
    provider: string;
    model: string;
    promptVersion: string;
    curriculumVersionId: string;
    usage: AiUsage;
    latencyMs: number;
  };
  // The type of `question`; multiple choice when not given.
  type?: BuiltQuestionType;
  question: GeneratedQuestion;
  answerRules?: AnswerRules | null;
  // The difficulty the new version was written for (stored on the version, R13).
  difficulty: "mudah" | "sedang" | "sulit";
  now: Date;
  // The pipeline's own regeneration is always version 2; a teacher's regeneration passes max + 1.
  versionNo?: number;
  // The generation run's task (a teacher's regeneration is `regenerate_question`).
  task?: string;
  // Further question columns set in the same UPDATE (approval, row version, difficulty).
  questionPatch?: PgUpdateSetSource<typeof questions>;
  // Material mode: the new version's validated material citations.
  materialSources?: MaterialSourceRow[];
}

// A regenerated version of an existing question (version 2 unless `versionNo` says otherwise). Call
// it inside a transaction (a savepoint): the unique (question_id, version_no) constraint turns a
// second regeneration of the same number into an error that rolls back.
export async function persistRegeneratedVersion(
  db: AnyDb,
  input: PersistRegeneratedInput,
): Promise<{ versionId: string; runId: string | null }> {
  const [run] =
    input.requestId === null
      ? [null]
      : await db
          .insert(generationRuns)
          .values({
            ownerId: input.ownerId,
            requestId: input.requestId,
            task: input.task ?? TASK,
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

  const type = typeDef(input.type ?? "multiple_choice");
  const content = type.toVersion(input.question);
  // A question of a stimulus set stays in it. The figure is the new content's own: the old one
  // described the content being replaced.
  const replaced = (
    await db
      .select({ stimulusId: questionVersions.stimulusId, topicId: questions.topicId })
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .where(
        and(eq(questions.id, input.questionId), eq(questions.ownerId, input.ownerId)),
      )
  ).at(0);
  const [version] = await db
    .insert(questionVersions)
    .values({
      ownerId: input.ownerId,
      questionId: input.questionId,
      versionNo: input.versionNo ?? 2,
      author: "ai",
      changeKind: "regenerated",
      difficulty: input.difficulty,
      ...content,
      sceneWords: input.question.scene_words ?? null,
      stimulusId: replaced?.stimulusId ?? null,
      answerRules: input.answerRules ?? null,
      verificationStatus: "belum_dapat_diverifikasi",
      generationRunId: run?.id ?? null,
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
    rows: input.materialSources ?? [],
    now: input.now,
  });

  await db
    .update(questions)
    .set({
      ...input.questionPatch,
      currentVersionId: version.id,
      updatedAt: input.now,
      searchText: buildSearchText({
        texts: type.searchText(content),
        // The question's own topic: a job still running for an archived topic must not put its
        // codes back on a question that has moved.
        objectiveCodes: await loadObjectiveCodes(db, replaced?.topicId ?? input.topicId),
      }),
    })
    .where(and(eq(questions.id, input.questionId), eq(questions.ownerId, input.ownerId)));

  return { versionId: version.id, runId: run?.id ?? null };
}
