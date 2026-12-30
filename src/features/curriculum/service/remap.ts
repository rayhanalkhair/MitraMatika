import {
  and,
  asc,
  count,
  eq,
  inArray,
  isNotNull,
  notInArray,
  sql,
  type SQL,
} from "drizzle-orm";
import type { PgAsyncDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { AnyRelations } from "drizzle-orm/relations";
import { versionSearchTexts } from "@/features/question-types";
import {
  curriculumVersions,
  generationRequests,
  jobs,
  learningObjectives,
  materials,
  materialSections,
  questions,
  questionVersions,
  topics,
} from "@/lib/db/schema";
import type { Grade } from "@/lib/grades";
import { buildSearchText } from "@/lib/search/search-text";
import type { CurriculumSeed } from "../schema/seed-schema";
import { SeedConflictError } from "./seed-error";

type AnyDb = PgAsyncDatabase<PgQueryResultHKT, AnyRelations>;

const BATCH_SIZE = 200;
const LOCK_TIMEOUT = "10s";

export interface TopicMove {
  from: { versionCode: string; grade: Grade; stableKey: string };
  to: { grade: Grade; stableKey: string };
  questions: number;
  chapters: number;
  proposals: number;
}

interface Successor {
  id: string;
  grade: Grade;
  stableKey: string;
}

const oldKey = (versionCode: string, grade: number, stableKey: string) =>
  `${versionCode}:${String(grade)}:${stableKey}`;

async function countByTopic(
  db: AnyDb,
  table: typeof questions | typeof materialSections,
  topicIds: string[],
): Promise<Map<string | null, number>> {
  const rows = await db
    .select({ topicId: table.topicId, n: count() })
    .from(table)
    .where(inArray(table.topicId, topicIds))
    .groupBy(table.topicId);
  return new Map(rows.map((row) => [row.topicId, row.n]));
}

// How many materials' stored proposals name each topic.
async function countProposals(db: AnyDb): Promise<Map<string, number>> {
  const rows = await db
    .select({ proposal: materials.proposedMetadata })
    .from(materials)
    .where(isNotNull(materials.proposedMetadata));
  const counts = new Map<string, number>();
  for (const { proposal } of rows) {
    const chapters = (proposal as { chapters?: unknown } | null)?.chapters;
    if (!Array.isArray(chapters)) continue;
    const named = new Set(
      chapters.map((chapter) => (chapter as { topicId?: unknown } | null)?.topicId),
    );
    for (const id of named) {
      if (typeof id === "string") counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

// The search text holds the topic's objective codes, so it is rebuilt with the successor's.
async function moveQuestions(
  db: AnyDb,
  successors: Map<string, Successor>,
  batchSize: number,
) {
  const objectives = await db
    .select({ topicId: learningObjectives.topicId, code: learningObjectives.code })
    .from(learningObjectives)
    .where(
      inArray(
        learningObjectives.topicId,
        [...successors.values()].map((next) => next.id),
      ),
    )
    .orderBy(asc(learningObjectives.code));

  // A moved row no longer matches, so each pass reads the next batch.
  for (;;) {
    // Locked first and read in a second statement: an edit that committed while this waited for
    // its row is then read as it is now.
    const locked = await db
      .select({ id: questions.id })
      .from(questions)
      .where(inArray(questions.topicId, [...successors.keys()]))
      .orderBy(asc(questions.id))
      .limit(batchSize)
      .for("update");
    if (locked.length === 0) return;
    const rows = await db
      .select({
        id: questions.id,
        topicId: questions.topicId,
        type: questions.type,
        stemMd: questionVersions.stemMd,
        options: questionVersions.options,
        answer: questionVersions.answer,
        steps: questionVersions.steps,
        parts: questionVersions.parts,
        explanationMd: questionVersions.explanationMd,
      })
      .from(questions)
      .leftJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .where(
        inArray(
          questions.id,
          locked.map((row) => row.id),
        ),
      );

    const values: SQL[] = rows.flatMap((row) => {
      const next = successors.get(row.topicId);
      if (!next) return [];
      // Null without a current version (the joined columns are): the stored text stays.
      const searchText =
        row.stemMd === null || row.explanationMd === null
          ? null
          : buildSearchText({
              texts: versionSearchTexts(row.type, {
                stemMd: row.stemMd,
                options: row.options,
                answer: row.answer,
                steps: row.steps,
                parts: row.parts,
                explanationMd: row.explanationMd,
              }),
              objectiveCodes: objectives
                .filter((o) => o.topicId === next.id)
                .map((o) => o.code),
            });
      return sql`(${row.id}::uuid, ${next.id}::uuid, ${next.grade}::smallint, ${searchText}::text)`;
    });
    await db.execute(sql`
      update ${questions}
      set topic_id = v.topic_id,
          grade = v.grade,
          learning_objective_id = null,
          search_text = coalesce(v.search_text, ${questions.searchText})
      from (values ${sql.join(values, sql`, `)}) as v(id, topic_id, grade, search_text)
      where ${questions.id} = v.id`);
  }
}

async function moveChapters(db: AnyDb, successors: Map<string, Successor>) {
  const pairs = [...successors].map(
    ([from, next]) => sql`(${from}::uuid, ${next.id}::uuid)`,
  );
  await db.execute(sql`
    update ${materialSections}
    set topic_id = v.new_id
    from (values ${sql.join(pairs, sql`, `)}) as v(old_id, new_id)
    where ${materialSections.topicId} = v.old_id`);
}

async function moveProposals(db: AnyDb, successors: Map<string, Successor>) {
  // As text first: postgres.js would JSON-encode the string again if it were bound as jsonb.
  const map = sql`${JSON.stringify(
    Object.fromEntries([...successors].map(([from, next]) => [from, next.id])),
  )}::text::jsonb`;
  const chapters = sql`jsonb_array_elements(
    case when jsonb_typeof(${materials.proposedMetadata} -> 'chapters') = 'array'
    then ${materials.proposedMetadata} -> 'chapters' else '[]'::jsonb end)`;
  await db.execute(sql`
    update ${materials}
    set proposed_metadata = jsonb_set(${materials.proposedMetadata}, '{chapters}', (
      select jsonb_agg(
        case when ${map} ? (chapter ->> 'topicId')
          then jsonb_set(chapter, '{topicId}', ${map} -> (chapter ->> 'topicId'))
          else chapter end
        order by position)
      from ${chapters} with ordinality as c(chapter, position)))
    where exists (
      select 1 from ${chapters} as c(chapter) where ${map} ? (chapter ->> 'topicId'))`);
}

// Requests whose job may still write under an old topic. Counted by the job, not the request's
// status, so a request whose job died does not count forever.
export async function countWaitingRequests(
  db: AnyDb,
  versionId: string,
): Promise<number> {
  const rows = await db
    .select({ n: count() })
    .from(generationRequests)
    .innerJoin(jobs, eq(jobs.id, generationRequests.jobId))
    .where(
      and(
        notInArray(jobs.status, ["succeeded", "failed", "cancelled"]),
        sql`${generationRequests.params} ->> 'curriculumVersionId' is distinct from ${versionId}`,
      ),
    );
  return rows.at(0)?.n ?? 0;
}

/**
 * Points every saved question, material chapter and stored structure proposal at the successor of
 * its old topic, inside the caller's transaction. Old topics are those of the versions just
 * archived and of the versions the seed replaces, so a later run also picks up what a request
 * still running during the switch saved. Refuses when saved data would be left without a
 * successor.
 *
 * Question versions, their sources, generation requests and assessments are history and keep the
 * old topic. `row_version`, approval, status and `updated_at` are left alone, so an open editor
 * and an approved assessment stay valid.
 */
export async function moveSavedData(
  db: AnyDb,
  seed: CurriculumSeed,
  input: {
    versionId: string;
    archivedVersions: readonly string[];
    batchSize?: number | undefined;
  },
): Promise<TopicMove[]> {
  const codes = new Set([
    ...input.archivedVersions,
    ...seed.topics.flatMap((topic) => (topic.replaces ?? []).map((r) => r.versionCode)),
  ]);
  codes.delete(seed.version.code);
  if (codes.size === 0) return [];
  await db.execute(sql.raw(`set local lock_timeout = '${LOCK_TIMEOUT}'`));
  const oldTopics = await db
    .select({
      id: topics.id,
      versionCode: curriculumVersions.code,
      grade: topics.grade,
      stableKey: topics.stableKey,
      title: topics.title,
    })
    .from(topics)
    .innerJoin(curriculumVersions, eq(curriculumVersions.id, topics.curriculumVersionId))
    .where(inArray(curriculumVersions.code, [...codes]))
    .orderBy(asc(curriculumVersions.code), asc(topics.grade), asc(topics.sortOrder));
  if (oldTopics.length === 0) return [];

  const newTopics = await db
    .select({ id: topics.id, grade: topics.grade, stableKey: topics.stableKey })
    .from(topics)
    .where(eq(topics.curriculumVersionId, input.versionId));
  const replaced = new Map(
    seed.topics.map((t) => [`${String(t.grade)}:${t.stableKey}`, t.replaces ?? []]),
  );
  const claimed = new Map(
    newTopics.flatMap((t) =>
      (replaced.get(`${String(t.grade)}:${t.stableKey}`) ?? []).map((old) => [
        oldKey(old.versionCode, old.grade, old.stableKey),
        { id: t.id, grade: t.grade as Grade, stableKey: t.stableKey },
      ]),
    ),
  );

  const oldIds = oldTopics.map((t) => t.id);
  const questionCounts = await countByTopic(db, questions, oldIds);
  const chapterCounts = await countByTopic(db, materialSections, oldIds);
  const proposalCounts = await countProposals(db);

  const successors = new Map<string, Successor>();
  const moves: TopicMove[] = [];
  const stranded: string[] = [];
  for (const old of oldTopics) {
    const used = {
      questions: questionCounts.get(old.id) ?? 0,
      chapters: chapterCounts.get(old.id) ?? 0,
      proposals: proposalCounts.get(old.id) ?? 0,
    };
    const next = claimed.get(oldKey(old.versionCode, old.grade, old.stableKey));
    const inUse = used.questions + used.chapters + used.proposals > 0;
    if (!next) {
      if (inUse) {
        stranded.push(
          `"${old.title}" (versi ${old.versionCode}, kelas ${String(old.grade)}, ${old.stableKey}): ` +
            `${String(used.questions)} soal, ${String(used.chapters)} bab materi, ${String(used.proposals)} usulan struktur`,
        );
      }
      continue;
    }
    successors.set(old.id, next);
    if (inUse) {
      moves.push({
        from: {
          versionCode: old.versionCode,
          grade: old.grade as Grade,
          stableKey: old.stableKey,
        },
        to: { grade: next.grade, stableKey: next.stableKey },
        ...used,
      });
    }
  }
  if (stranded.length > 0) {
    throw new SeedConflictError(
      "Aktivasi ditolak, tidak ada yang diubah. Topik berikut masih dipakai data tersimpan, " +
        `tetapi berkas seed tidak menyebut penggantinya (replaces): ${stranded.join("; ")}`,
    );
  }
  if (moves.length === 0) return [];

  await moveQuestions(db, successors, input.batchSize ?? BATCH_SIZE);
  await moveChapters(db, successors);
  await moveProposals(db, successors);
  return moves;
}
