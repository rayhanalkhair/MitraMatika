// A question the teacher writes: it goes straight into the Bank Soal as version 1. The service
// connection does not enforce RLS and teachers may not insert, so every row names owner_id.
import { and, count, eq, gte, lt, sql } from "drizzle-orm";
import { createCurriculumRepository } from "@/features/curriculum";
import {
  fromDbStatus,
  insertVerificationRun,
  jakartaDayWindow,
  loadObjectiveCodes,
  toDbStatus,
  type AnyDb,
} from "@/features/generation";
import { typeDef } from "@/features/question-types";
import { VERIFIER_VERSION, type QuestionStatus } from "@/features/verification";
import {
  questions,
  questionSources,
  questionVersions,
  topics,
  verificationRuns,
} from "@/lib/db/schema";
import type { Grade } from "@/lib/grades";
import { err, ok, type Result } from "@/lib/result";
import { buildSearchText } from "@/lib/search/search-text";
import type { EditInput } from "../schema/edit-input";
import { readOverrideNote } from "./decision";
import { checkDraft, draftNew, followKey, type Difficulty } from "./draft-question";
import { findInvalidEditFields } from "./edit-question";

// Against abuse: no teacher types this many in a day.
export const OWN_QUESTION_DAILY_LIMIT = 200;

export interface CreateOwnInput {
  ownerId: string;
  /** Made by the form: a repeated request finds the question it already made. */
  questionId: string;
  grade: Grade;
  topicId: string;
  difficulty: Difficulty;
  content: EditInput;
  /** Why the teacher saves a question the checks contradict. */
  note?: string;
  /** Runs in the saving transaction, for a new question only. */
  afterSave?: (
    tx: AnyDb,
    saved: { ownerId: string; questionId: string; versionId: string },
  ) => Promise<void>;
  now: Date;
}

export type CreateOwnFailure =
  | { code: "conflict" | "topic" | "invalidNote" }
  | { code: "invalid"; fields: string[] }
  | { code: "findings"; findings: string[] }
  | { code: "dailyLimit"; limit: number };

export interface CreateOwnSuccess {
  questionId: string;
  versionId: string;
  status: QuestionStatus;
}

export async function createOwnQuestion(
  db: AnyDb,
  input: CreateOwnInput,
): Promise<Result<CreateOwnSuccess, CreateOwnFailure>> {
  const { ownerId, questionId, grade, topicId, difficulty, now } = input;
  const content = followKey(input.content);
  return db.transaction(
    async (tx): Promise<Result<CreateOwnSuccess, CreateOwnFailure>> => {
      // One save at a time per teacher, so neither a double click nor the cap can be raced.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`own_question:${ownerId}`}, 0))`,
      );
      const existing = await findSaved(tx, ownerId, questionId);
      if (existing) return ok(existing);
      const taken = await tx
        .select({ id: questions.id })
        .from(questions)
        .where(eq(questions.id, questionId));
      if (taken.length > 0) return err<CreateOwnFailure>({ code: "conflict" });

      const fields = findInvalidEditFields(content);
      if (fields.length > 0) return err<CreateOwnFailure>({ code: "invalid", fields });

      const curriculum = await createCurriculumRepository(tx).getActiveVersion();
      const topic = curriculum
        ? (
            await tx
              .select({ id: topics.id, sourceRef: topics.sourceRef })
              .from(topics)
              .where(
                and(
                  eq(topics.id, topicId),
                  eq(topics.grade, grade),
                  eq(topics.curriculumVersionId, curriculum.id),
                ),
              )
          ).at(0)
        : undefined;
      if (!topic) return err<CreateOwnFailure>({ code: "topic" });

      const day = jakartaDayWindow(now);
      const today = (
        await tx
          .select({ n: count() })
          .from(questions)
          .where(
            and(
              eq(questions.ownerId, ownerId),
              eq(questions.origin, "manual"),
              gte(questions.createdAt, day.start),
              lt(questions.createdAt, day.end),
            ),
          )
      ).at(0);
      if ((today?.n ?? 0) >= OWN_QUESTION_DAILY_LIMIT) {
        return err<CreateOwnFailure>({
          code: "dailyLimit",
          limit: OWN_QUESTION_DAILY_LIMIT,
        });
      }

      const type = content.type ?? "multiple_choice";
      const draft = draftNew(content, difficulty);
      const { status, checks, contradictions } = checkDraft(type, draft, {
        figure: null,
        crossVerdict: "unknown",
      });
      const contradicted = status === "ketidaksesuaian";
      const note = contradicted ? readOverrideNote(input.note) : null;
      if (contradicted && input.note === undefined) {
        return err<CreateOwnFailure>({ code: "findings", findings: contradictions });
      }
      if (contradicted && note === null) {
        return err<CreateOwnFailure>({ code: "invalidNote" });
      }

      const columns = typeDef(type).toVersion(draft.question);
      await tx.insert(questions).values({
        id: questionId,
        ownerId,
        status: "approved",
        origin: "manual",
        grade,
        type,
        difficulty,
        cognitiveLevel: content.level ?? null,
        topicId,
        bankedAt: now,
        approvedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const [version] = await tx
        .insert(questionVersions)
        .values({
          ownerId,
          questionId,
          versionNo: 1,
          author: "teacher",
          // There is no "written": version 1 by a teacher is what says so.
          changeKind: "edited",
          difficulty,
          ...columns,
          verificationStatus: toDbStatus(status),
          createdAt: now,
        })
        .returning({ id: questionVersions.id });
      await tx.insert(questionSources).values({
        ownerId,
        questionVersionId: version.id,
        kind: "curriculum",
        topicId,
        anchorLabel: topic.sourceRef,
        createdAt: now,
      });
      await insertVerificationRun(tx, {
        ownerId,
        versionId: version.id,
        verifierVersion: VERIFIER_VERSION,
        status,
        checks,
        crossCheck: null,
        now,
      });
      await tx
        .update(questions)
        .set({
          currentVersionId: version.id,
          approvedVersionId: version.id,
          approvalOverride:
            note === null ? null : { note, versionId: version.id, at: now.toISOString() },
          searchText: buildSearchText({
            texts: typeDef(type).searchText(columns),
            objectiveCodes: await loadObjectiveCodes(tx, topicId),
          }),
        })
        .where(and(eq(questions.id, questionId), eq(questions.ownerId, ownerId)));

      await input.afterSave?.(tx, { ownerId, questionId, versionId: version.id });
      return ok<CreateOwnSuccess>({ questionId, versionId: version.id, status });
    },
  );
}

// The question this teacher already made with this id.
async function findSaved(
  db: AnyDb,
  ownerId: string,
  questionId: string,
): Promise<CreateOwnSuccess | null> {
  const row = (
    await db
      .select({ versionId: questionVersions.id, status: verificationRuns.status })
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.questionId, questions.id),
          eq(questionVersions.ownerId, questions.ownerId),
          eq(questionVersions.versionNo, 1),
        ),
      )
      .innerJoin(
        verificationRuns,
        and(
          eq(verificationRuns.questionVersionId, questionVersions.id),
          eq(verificationRuns.ownerId, questions.ownerId),
        ),
      )
      .where(
        and(
          eq(questions.id, questionId),
          eq(questions.ownerId, ownerId),
          eq(questions.origin, "manual"),
        ),
      )
      .limit(1)
  ).at(0);
  return row
    ? {
        questionId,
        versionId: row.versionId,
        status: fromDbStatus(row.status) as QuestionStatus,
      }
    : null;
}
