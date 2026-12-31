// The one list of the trash page. A union over the six tables finds, filters, sorts and counts in
// SQL; only the rows of the page shown are then read in full, by their kind's own read model. Runs
// under runAsUser, and every branch names owner_id as well.
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNotNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { unionAll, type PgColumn } from "drizzle-orm/pg-core";
import {
  assessments,
  folders,
  materials,
  questions,
  questionVersions,
  schoolTemplates,
  solverSessions,
  topics,
} from "@/lib/db/schema";
import type { AnyDb } from "@/features/generation";
import { TRASH_PAGE_SIZE, type TrashKind, type TrashQuery } from "../schema/trash-query";
import { listTrashedAssessments, type TrashedAssessment } from "./assessment-trash";
import {
  listTrashedFolders,
  listTrashedMaterials,
  type TrashedFolder,
  type TrashedMaterial,
} from "./material-trash";
import { listTrashedSolverSessions, type TrashedSolverSession } from "./solver-trash";
import { listTrashedTemplates, type TrashedTemplate } from "./template-trash";
import { listTrash, type TrashItem } from "./trash";

export type TrashEntry =
  | { kind: "question"; item: TrashItem }
  | { kind: "assessment"; item: TrashedAssessment }
  | { kind: "template"; item: TrashedTemplate }
  | { kind: "material"; item: TrashedMaterial }
  | { kind: "folder"; item: TrashedFolder }
  | { kind: "solver_session"; item: TrashedSolverSession };

export interface TrashPage {
  entries: TrashEntry[];
  /** How many rows the filters keep. */
  total: number;
  /** How many rows the trash holds. */
  trashed: number;
  page: number;
  pageCount: number;
}

// Midnight in Jakarta, which has no daylight saving.
const jakartaDay = (date: string, plusDays = 0) =>
  new Date(Date.parse(`${date}T00:00:00+07:00`) + plusDays * 86_400_000);

interface TrashTable {
  id: PgColumn;
  ownerId: PgColumn;
  deletedAt: PgColumn;
  purgeAfter: PgColumn;
}

/** The id and dates of every row in the owner's trash that the query keeps. */
function matching(
  db: AnyDb,
  ownerId: string,
  query: Partial<Pick<TrashQuery, "q" | "kind" | "from" | "to">>,
) {
  // LIKE wildcards in the search words are matched literally.
  const like =
    query.q === undefined ? undefined : `%${query.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = (table: TrashTable, ...names: (PgColumn | SQL)[]) =>
    and(
      eq(table.ownerId, ownerId),
      isNotNull(table.deletedAt),
      query.from ? gte(table.deletedAt, jakartaDay(query.from)) : undefined,
      query.to ? lt(table.deletedAt, jakartaDay(query.to, 1)) : undefined,
      like === undefined ? undefined : or(...names.map((name) => ilike(name, like))),
    );
  const columns = (kind: TrashKind, table: TrashTable) => ({
    kind: sql<TrashKind>`${sql.raw(`'${kind}'`)}`.as("kind"),
    id: table.id,
    deletedAt: table.deletedAt,
    purgeAfter: table.purgeAfter,
  });
  const solverText = sql`coalesce(${solverSessions.confirmedMd}, ${solverSessions.extractedMd}, ${solverSessions.inputText})`;
  const all = unionAll(
    db
      .select(columns("question", questions))
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .innerJoin(topics, eq(topics.id, questions.topicId))
      .where(where(questions, questionVersions.stemMd, topics.title)),
    db
      .select(columns("assessment", assessments))
      .from(assessments)
      .where(where(assessments, assessments.title)),
    db
      .select(columns("template", schoolTemplates))
      .from(schoolTemplates)
      .where(where(schoolTemplates, schoolTemplates.name, schoolTemplates.schoolName)),
    db
      .select(columns("material", materials))
      .from(materials)
      .where(where(materials, materials.title)),
    db
      .select(columns("folder", folders))
      .from(folders)
      .where(where(folders, folders.name)),
    db
      .select(columns("solver_session", solverSessions))
      .from(solverSessions)
      // What was typed too: its maths is rewritten as formulas in the confirmed text.
      .where(where(solverSessions, solverText, solverSessions.inputText)),
  ).as("trash_rows");
  return { all, filter: query.kind ? eq(all.kind, query.kind) : undefined };
}

async function countRows(db: AnyDb, source: ReturnType<typeof matching>) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(source.all)
    .where(source.filter);
  return total;
}

/** The full rows of the kinds on this page, keyed by id. */
async function readEntries(
  db: AnyDb,
  input: { ownerId: string; now: Date },
  rows: { kind: TrashKind; id: unknown }[],
): Promise<Map<unknown, TrashEntry>> {
  const entries = new Map<unknown, TrashEntry>();
  const read = async <T>(
    kind: TrashKind,
    list: (
      db: AnyDb,
      input: { ownerId: string; now: Date; ids: string[] },
    ) => Promise<T[]>,
    add: (item: T) => void,
  ) => {
    const ids = rows.filter((row) => row.kind === kind).map((row) => String(row.id));
    if (ids.length === 0) return;
    for (const item of await list(db, { ...input, ids })) add(item);
  };
  await read("question", listTrash, (item) =>
    entries.set(item.questionId, { kind: "question", item }),
  );
  await read("assessment", listTrashedAssessments, (item) =>
    entries.set(item.assessmentId, { kind: "assessment", item }),
  );
  await read("template", listTrashedTemplates, (item) =>
    entries.set(item.templateId, { kind: "template", item }),
  );
  await read("material", listTrashedMaterials, (item) =>
    entries.set(item.materialId, { kind: "material", item }),
  );
  await read("folder", listTrashedFolders, (item) =>
    entries.set(item.folderId, { kind: "folder", item }),
  );
  await read("solver_session", listTrashedSolverSessions, (item) =>
    entries.set(item.sessionId, { kind: "solver_session", item }),
  );
  return entries;
}

/** One page of everything in the owner's trash. A page past the end gives the last one. */
export async function getTrashPage(
  db: AnyDb,
  input: { ownerId: string; now: Date; query: TrashQuery },
): Promise<TrashPage> {
  const { ownerId, now, query } = input;
  const source = matching(db, ownerId, query);
  const total = await countRows(db, source);
  const filtered = Boolean(query.q ?? query.kind ?? query.from ?? query.to);
  const trashed = filtered ? await countRows(db, matching(db, ownerId, {})) : total;
  const pageCount = Math.max(1, Math.ceil(total / TRASH_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const { all } = source;
  const rows = await db
    .select({ kind: all.kind, id: all.id })
    .from(all)
    .where(source.filter)
    .orderBy(
      query.sort === "soonest" ? asc(all.purgeAfter) : desc(all.deletedAt),
      asc(all.id),
    )
    .limit(TRASH_PAGE_SIZE)
    .offset((page - 1) * TRASH_PAGE_SIZE);
  const entries = await readEntries(db, { ownerId, now }, rows);
  // A row restored or purged between the two reads is left out.
  return {
    entries: rows.flatMap((row) => entries.get(row.id) ?? []),
    total,
    trashed,
    page,
    pageCount,
  };
}
