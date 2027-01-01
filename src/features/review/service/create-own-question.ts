// A question the teacher writes: it goes straight into the Bank Soal as version 1. The service
// connection does not enforce RLS and teachers may not insert, so every row names owner_id.
import { createHash } from "node:crypto";
import { and, asc, count, eq, gte, lt, sql } from "drizzle-orm";
import { createCurriculumRepository } from "@/features/curriculum";
import {
  fromDbStatus,
  insertVerificationRun,
  jakartaDayWindow,
  loadObjectiveCodes,
  toDbStatus,
  type AnyDb,
} from "@/features/generation";
import { fitQuestionRules, typeDef } from "@/features/question-types";
import { VERIFIER_VERSION, type QuestionStatus } from "@/features/verification";
import {
  questions,
  questionSources,
  questionVersions,
  topics,
  verificationRuns,
} from "@/lib/db/schema";
import { readAnswerDefaults } from "@/lib/answer-defaults";
import type { Grade } from "@/lib/grades";
import { err, ok, type Result } from "@/lib/result";
import { buildSearchText } from "@/lib/search/search-text";
import type { EditInput } from "../schema/edit-input";
import { readOverrideNote } from "./decision";
import {
  canonicalJson,
  checkDraft,
  draftNew,
  followKey,
  type Difficulty,
} from "./draft-question";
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
  /** This request had saved it already: nothing was written now. */
  repeated?: true;
}

export async function createOwnQuestion(
  db: AnyDb,
  input: CreateOwnInput,
): Promise<Result<CreateOwnSuccess, CreateOwnFailure>> {
  const { ownerId, grade, topicId, difficulty, now } = input;
  const content = followKey(input.content);
  return db.transaction(
    async (tx): Promise<Result<CreateOwnSuccess, CreateOwnFailure>> => {
      // One save at a time per teacher, so neither a double click nor the cap can be raced.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`own_question:${ownerId}`}, 0))`,
      );
      const fields = findInvalidEditFields(content);
      if (fields.length > 0) return err<CreateOwnFailure>({ code: "invalid", fields });

      const type = content.type ?? "multiple_choice";
      const draft = draftNew(content, difficulty);
      const columns = typeDef(type).toVersion(draft.question);
      const ruled = content.type === "short_answer" || content.type === "essay";
      // A repeat is told by what was sent: a default may have changed since the first save.
      const sent = ruled ? content.answerRules : undefined;
      const written = canonicalJson({
        grade,
        topicId,
        difficulty,
        type,
        level: content.level ?? null,
        columns,
        answerRules: sent,
      });
      const find = (id: string) =>
        findSaved(tx, ownerId, id, Object.keys(columns), sent !== undefined);

      // A repeated request finds what it saved. When the form's id holds something else (its
      // answer was lost and the teacher typed on) or a trashed question, this one is saved
      // beside it, under an id that its own repeat arrives at too.
      let questionId = input.questionId;
      let existing = await find(questionId);
      while (existing) {
        if (!existing.trashed && existing.fingerprint === written) {
          return ok<CreateOwnSuccess>({ ...existing.saved, repeated: true });
        }
        questionId = derivedId(questionId, written);
        existing = await find(questionId);
      }
      const taken = await tx
        .select({ id: questions.id })
        .from(questions)
        .where(eq(questions.id, questionId));
      if (taken.length > 0) return err<CreateOwnFailure>({ code: "conflict" });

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

      // A rule left out is the teacher's default, fitted to what was typed.
      const answerRules =
        ruled && sent === undefined
          ? fitQuestionRules(
              type,
              draft.question,
              await readAnswerDefaults(tx, ownerId),
              {
                typed: true,
              },
            )
          : (sent ?? null);
      const { status, checks, contradictions } = checkDraft(type, draft, {
        figure: null,
        crossVerdict: "unknown",
        rules: answerRules,
      });
      const contradicted = status === "ketidaksesuaian";
      const note = contradicted ? readOverrideNote(input.note) : null;
      if (contradicted && input.note === undefined) {
        return err<CreateOwnFailure>({ code: "findings", findings: contradictions });
      }
      if (contradicted && note === null) {
        return err<CreateOwnFailure>({ code: "invalidNote" });
      }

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
          answerRules,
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

function derivedId(id: string, written: string): string {
  const hex = createHash("sha256").update(`${id}${written}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// The question this teacher already made with this id, and what was written into it.
async function findSaved(
  db: AnyDb,
  ownerId: string,
  questionId: string,
  columns: string[],
  withRules: boolean,
): Promise<{ saved: CreateOwnSuccess; fingerprint: string; trashed: boolean } | null> {
  const row = (
    await db
      .select({
        version: questionVersions,
        status: verificationRuns.status,
        grade: questions.grade,
        topicId: questions.topicId,
        type: questions.type,
        level: questions.cognitiveLevel,
        deletedAt: questions.deletedAt,
      })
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
      .orderBy(asc(verificationRuns.createdAt), asc(verificationRuns.id))
      .limit(1)
  ).at(0);
  if (!row) return null;
  const stored = row.version as Record<string, unknown>;
  return {
    saved: {
      questionId,
      versionId: row.version.id,
      status: fromDbStatus(row.status) as QuestionStatus,
    },
    fingerprint: canonicalJson({
      grade: row.grade,
      topicId: row.topicId,
      difficulty: row.version.difficulty,
      type: row.type,
      level: row.level,
      columns: Object.fromEntries(columns.map((name) => [name, stored[name]])),
      answerRules: withRules ? row.version.answerRules : undefined,
    }),
    trashed: row.deletedAt !== null,
  };
}
