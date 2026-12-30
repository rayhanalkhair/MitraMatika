// The items of an assessment (decisions 2 to 4): add from the bank (pinning the question's current
// version), remove, move and update to the latest version. Every write locks the assessment first
// and is refused while it is approved (lock.ts). The caller applies `runAsUser`; each statement also
// names owner_id.
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { inBank } from "@/features/bank";
import { builtQuestionType } from "@/features/question-types";
import {
  assessmentItems,
  assessmentSections,
  questions,
  questionVersions,
} from "@/lib/db/schema";
import { err, ok, type Result } from "@/lib/result";
import { isUuid, lockAssessment, touchAssessment, type AssessmentDb } from "./lock";
import { appSectionTitle, isAppSectionTitle } from "./section-title";
import { setBlocks } from "./shuffle";

export type ItemFailure =
  | "notFound"
  | "approved"
  | "sectionNotFound"
  | "notBanked"
  | "pendingCheck"
  | "tooManyItems"
  | "tooManyAtOnce";

/** A refused question, named: it left the bank, or its newer version waits for its check. */
export interface QuestionRefusal {
  code: "notBanked" | "pendingCheck";
  questionId: string;
}

/** The most questions one assessment holds, and the most ids one add may carry. */
export const MAX_ITEMS = 200;
export const MAX_ADD_PER_CALL = 50;

async function sectionBelongs(
  tx: AssessmentDb,
  input: { ownerId: string; assessmentId: string; sectionId: string },
): Promise<boolean> {
  if (!isUuid(input.sectionId)) return false;
  const rows = await tx
    .select({ id: assessmentSections.id })
    .from(assessmentSections)
    .where(
      and(
        eq(assessmentSections.id, input.sectionId),
        eq(assessmentSections.assessmentId, input.assessmentId),
        eq(assessmentSections.ownerId, input.ownerId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** The items of a section in order, each with the stimulus of its pinned version. */
async function sectionEntries(
  tx: AssessmentDb,
  input: { ownerId: string; sectionId: string },
): Promise<{ id: string; questionId: string; stimulusId: string | null }[]> {
  return tx
    .select({
      id: assessmentItems.id,
      questionId: assessmentItems.questionId,
      stimulusId: questionVersions.stimulusId,
    })
    .from(assessmentItems)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, assessmentItems.questionVersionId),
        eq(questionVersions.ownerId, assessmentItems.ownerId),
      ),
    )
    .where(
      and(
        eq(assessmentItems.sectionId, input.sectionId),
        eq(assessmentItems.ownerId, input.ownerId),
      ),
    )
    .orderBy(asc(assessmentItems.sortOrder), asc(assessmentItems.id));
}

/** The item ids of a section in order. */
const sectionItemIds = async (
  tx: AssessmentDb,
  input: { ownerId: string; sectionId: string },
): Promise<string[]> => (await sectionEntries(tx, input)).map((entry) => entry.id);

/**
 * Rewrites a section so the stored order is the printed one: the items of a set stand together,
 * where its first one is.
 */
async function gatherSets(
  tx: AssessmentDb,
  input: { ownerId: string; sectionId: string },
): Promise<void> {
  const entries = await sectionEntries(tx, input);
  const sets = new Map(
    entries.flatMap((entry) =>
      entry.stimulusId ? [[entry.id, entry.stimulusId] as const] : [],
    ),
  );
  const ids = entries.map((entry) => entry.id);
  const gathered = setBlocks(ids, sets).flat();
  if (gathered.some((id, index) => id !== ids[index])) {
    await writeSectionOrder(tx, { ...input, itemIds: gathered });
  }
}

/** The banked questions of these stimulus sets, in their order inside the set. */
async function bankedSetMembers(
  tx: AssessmentDb,
  input: { ownerId: string; stimulusIds: string[] },
): Promise<{ id: string; stimulusId: string | null }[]> {
  if (input.stimulusIds.length === 0) return [];
  return tx
    .select({ id: questions.id, stimulusId: questionVersions.stimulusId })
    .from(questions)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, questions.currentVersionId),
        eq(questionVersions.ownerId, questions.ownerId),
      ),
    )
    .where(
      and(inBank(input.ownerId), inArray(questionVersions.stimulusId, input.stimulusIds)),
    )
    .orderBy(asc(questions.setPosition), asc(questions.id));
}

/** The stimulus of each of these questions' current versions. */
async function stimulusOfQuestions(
  tx: AssessmentDb,
  input: { ownerId: string; questionIds: string[] },
): Promise<Map<string, string>> {
  const rows = await tx
    .select({ id: questions.id, stimulusId: questionVersions.stimulusId })
    .from(questions)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, questions.currentVersionId),
        eq(questionVersions.ownerId, questions.ownerId),
      ),
    )
    .where(
      and(eq(questions.ownerId, input.ownerId), inArray(questions.id, input.questionIds)),
    );
  return new Map(
    rows.flatMap((row) =>
      row.stimulusId === null ? [] : [[row.id, row.stimulusId] as const],
    ),
  );
}

/**
 * Puts exactly these items, in this order, into the section: dense sort_order from 0, in one
 * statement (an item that is already in place is rewritten with the same values).
 */
export async function writeSectionOrder(
  tx: AssessmentDb,
  input: { ownerId: string; sectionId: string; itemIds: string[] },
): Promise<void> {
  if (input.itemIds.length === 0) return;
  const rows = sql.join(
    input.itemIds.map((id, index) => sql`(${id}::uuid, ${index}::int)`),
    sql`, `,
  );
  await tx.execute(sql`
    update assessment_items as i
    set section_id = ${input.sectionId}::uuid, sort_order = v.position, updated_at = now()
    from (values ${rows}) as v(id, position)
    where i.id = v.id and i.owner_id = ${input.ownerId}::uuid
  `);
}

/**
 * Names the first section after what it holds, while its title is still one the app gave. A title
 * the teacher typed stays.
 */
export async function retitleFirstSection(
  tx: AssessmentDb,
  input: { ownerId: string; assessmentId: string; changed: ReadonlySet<string> },
): Promise<void> {
  const { ownerId, assessmentId } = input;
  const first = (
    await tx
      .select({ id: assessmentSections.id, title: assessmentSections.title })
      .from(assessmentSections)
      .where(
        and(
          eq(assessmentSections.assessmentId, assessmentId),
          eq(assessmentSections.ownerId, ownerId),
        ),
      )
      .orderBy(asc(assessmentSections.sortOrder), asc(assessmentSections.id))
      .limit(1)
  ).at(0);
  if (!first || !input.changed.has(first.id) || !isAppSectionTitle(first.title)) return;
  const rows = await tx
    .select({ type: questions.type })
    .from(assessmentItems)
    .innerJoin(
      questions,
      and(
        eq(questions.id, assessmentItems.questionId),
        eq(questions.ownerId, assessmentItems.ownerId),
      ),
    )
    .where(
      and(eq(assessmentItems.sectionId, first.id), eq(assessmentItems.ownerId, ownerId)),
    );
  const title = appSectionTitle(rows.flatMap((row) => builtQuestionType(row.type) ?? []));
  if (title === first.title) return;
  await tx
    .update(assessmentSections)
    .set({ title, updatedAt: sql`now()` })
    .where(
      and(eq(assessmentSections.id, first.id), eq(assessmentSections.ownerId, ownerId)),
    );
}

/**
 * Adds the questions at the end of the section, in the given order, each pinned to its current
 * version. A question of a stimulus set brings the rest of its banked set, in the set's order; one
 * whose set is already in the assessment joins it there. A question already in the assessment (in
 * any section) is skipped, as is a repeated id. One question that is not in the bank (unbanked,
 * trashed, a draft, foreign, unknown, or waiting for a new check) refuses the whole call: nothing
 * is added.
 */
export async function addItems(
  tx: AssessmentDb,
  input: {
    ownerId: string;
    assessmentId: string;
    sectionId: string;
    questionIds: string[];
  },
): Promise<Result<{ added: number; skipped: number }, ItemFailure | QuestionRefusal>> {
  const { ownerId, assessmentId, sectionId } = input;
  if (input.questionIds.length > MAX_ADD_PER_CALL) return err("tooManyAtOnce");
  const locked = await lockAssessment(tx, { ownerId, assessmentId });
  if (!locked.ok) return locked;
  if (!(await sectionBelongs(tx, { ownerId, assessmentId, sectionId }))) {
    return err("sectionNotFound");
  }
  const wanted = [...new Set(input.questionIds)];
  if (wanted.some((id) => !isUuid(id))) return err("notBanked");
  if (wanted.length === 0) return ok({ added: 0, skipped: input.questionIds.length });

  const setOf = await stimulusOfQuestions(tx, { ownerId, questionIds: wanted });
  const members = await bankedSetMembers(tx, {
    ownerId,
    stimulusIds: [...new Set(setOf.values())],
  });
  // Each wanted question, a set's in place of the first of its questions asked for.
  const candidates = [
    ...new Set(
      wanted.flatMap((id) => {
        const set = setOf.get(id);
        if (set === undefined) return [id];
        const ids = members.filter((m) => m.stimulusId === set).map((m) => m.id);
        return ids.includes(id) ? ids : [id];
      }),
    ),
  ];
  for (const member of members) {
    if (member.stimulusId !== null) setOf.set(member.id, member.stimulusId);
  }

  const present = await tx
    .select({
      questionId: assessmentItems.questionId,
      sectionId: assessmentItems.sectionId,
      sortOrder: assessmentItems.sortOrder,
      stimulusId: questionVersions.stimulusId,
    })
    .from(assessmentItems)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, assessmentItems.questionVersionId),
        eq(questionVersions.ownerId, assessmentItems.ownerId),
      ),
    )
    .where(
      and(
        eq(assessmentItems.assessmentId, assessmentId),
        eq(assessmentItems.ownerId, ownerId),
      ),
    )
    .orderBy(asc(assessmentItems.sortOrder), asc(assessmentItems.id));
  const held = new Set(present.map((row) => row.questionId));
  const toAdd = candidates.filter((id) => !held.has(id));
  const skipped =
    input.questionIds.length - toAdd.filter((id) => wanted.includes(id)).length;
  if (toAdd.length === 0) return ok({ added: 0, skipped });

  // In the bank (what the picker lists), with the version to pin and the approved one.
  const inBankRows = await tx
    .select({
      id: questions.id,
      versionId: questions.currentVersionId,
      approvedVersionId: questions.approvedVersionId,
    })
    .from(questions)
    .where(and(inBank(ownerId), inArray(questions.id, toAdd)));
  const known = new Map(inBankRows.map((row) => [row.id, row]));
  for (const questionId of toAdd) {
    const row = known.get(questionId);
    if (!row) return err({ code: "notBanked", questionId });
    if (row.versionId === null || row.versionId !== row.approvedVersionId) {
      return err({ code: "pendingCheck", questionId });
    }
  }
  if (present.length + toAdd.length > MAX_ITEMS) return err("tooManyItems");

  // A set already in the assessment takes its new questions into its own section.
  const home = new Map(
    present.flatMap((row) =>
      row.stimulusId === null ? [] : [[row.stimulusId, row.sectionId] as const],
    ),
  );
  const last = present
    .filter((row) => row.sectionId === sectionId)
    .reduce((max, row) => Math.max(max, row.sortOrder), -1);
  const inserted = await tx
    .insert(assessmentItems)
    .values(
      toAdd.map((questionId, index) => ({
        ownerId,
        assessmentId,
        sectionId,
        questionId,
        questionVersionId: known.get(questionId)?.versionId ?? "",
        sortOrder: last + 1 + index,
      })),
    )
    .returning({ id: assessmentItems.id, questionId: assessmentItems.questionId });
  for (const [stimulusId, homeSection] of home) {
    const joining = toAdd.filter((id) => setOf.get(id) === stimulusId);
    if (joining.length === 0) continue;
    const ids = joining.flatMap(
      (questionId) => inserted.find((row) => row.questionId === questionId)?.id ?? [],
    );
    const entries = await sectionEntries(tx, { ownerId, sectionId: homeSection });
    const rest = entries.filter((entry) => !ids.includes(entry.id));
    const after = rest.findLastIndex((entry) => entry.stimulusId === stimulusId);
    const order = rest.map((entry) => entry.id);
    order.splice(after + 1, 0, ...ids);
    await writeSectionOrder(tx, { ownerId, sectionId: homeSection, itemIds: order });
    if (homeSection !== sectionId) {
      const source = await sectionItemIds(tx, { ownerId, sectionId });
      await writeSectionOrder(tx, { ownerId, sectionId, itemIds: source });
    }
  }
  const changed = new Set([sectionId, ...home.values()]);
  for (const section of changed) {
    await gatherSets(tx, { ownerId, sectionId: section });
  }
  await retitleFirstSection(tx, { ownerId, assessmentId, changed });
  await touchAssessment(tx, { ownerId, assessmentId });
  return ok({ added: toAdd.length, skipped });
}

interface ItemRef {
  id: string;
  assessmentId: string;
  sectionId: string;
  questionId: string;
  questionVersionId: string;
}

const itemRef = async (
  tx: AssessmentDb,
  ownerId: string,
  itemId: string,
): Promise<ItemRef | null> => {
  if (!isUuid(itemId)) return null;
  return (
    (
      await tx
        .select({
          id: assessmentItems.id,
          assessmentId: assessmentItems.assessmentId,
          sectionId: assessmentItems.sectionId,
          questionId: assessmentItems.questionId,
          questionVersionId: assessmentItems.questionVersionId,
        })
        .from(assessmentItems)
        .where(and(eq(assessmentItems.id, itemId), eq(assessmentItems.ownerId, ownerId)))
        .limit(1)
    ).at(0) ?? null
  );
};

/**
 * Finds the item, locks its assessment, and reads the item again under the lock (it may have been
 * removed meanwhile). `approved` and `notFound` come back as the failure.
 */
async function lockItem(
  tx: AssessmentDb,
  input: { ownerId: string; itemId: string },
): Promise<Result<ItemRef, "notFound" | "approved">> {
  const first = await itemRef(tx, input.ownerId, input.itemId);
  if (!first) return err("notFound");
  const locked = await lockAssessment(tx, {
    ownerId: input.ownerId,
    assessmentId: first.assessmentId,
  });
  if (!locked.ok) return locked;
  const item = await itemRef(tx, input.ownerId, input.itemId);
  return item ? ok(item) : err("notFound");
}

/** Removes the item and closes the gap in its section. */
export async function removeItem(
  tx: AssessmentDb,
  input: { ownerId: string; itemId: string },
): Promise<Result<void, "notFound" | "approved">> {
  const { ownerId } = input;
  const item = await lockItem(tx, input);
  if (!item.ok) return item;
  await tx
    .delete(assessmentItems)
    .where(
      and(eq(assessmentItems.id, item.data.id), eq(assessmentItems.ownerId, ownerId)),
    );
  const rest = await sectionItemIds(tx, { ownerId, sectionId: item.data.sectionId });
  await writeSectionOrder(tx, { ownerId, sectionId: item.data.sectionId, itemIds: rest });
  await retitleFirstSection(tx, {
    ownerId,
    assessmentId: item.data.assessmentId,
    changed: new Set([item.data.sectionId]),
  });
  await touchAssessment(tx, { ownerId, assessmentId: item.data.assessmentId });
  return ok();
}

/**
 * Moves the item to a place in a section of the same assessment (the index counts from 0 and is
 * clamped to the section's ends) and renumbers the sections it touches densely. An item of a
 * stimulus set takes its whole set with it, and nothing lands inside a set: a step down passes the
 * whole of the next set, a step up the whole of the one before.
 */
export async function moveItem(
  tx: AssessmentDb,
  input: { ownerId: string; itemId: string; toSectionId: string; toIndex: number },
): Promise<Result<void, ItemFailure>> {
  const { ownerId } = input;
  const found = await lockItem(tx, input);
  if (!found.ok) return found;
  const item = found.data;
  if (
    !(await sectionBelongs(tx, {
      ownerId,
      assessmentId: item.assessmentId,
      sectionId: input.toSectionId,
    }))
  ) {
    return err("sectionNotFound");
  }
  const source = await sectionEntries(tx, { ownerId, sectionId: item.sectionId });
  const setId = source.find((entry) => entry.id === item.id)?.stimulusId ?? null;
  const inBlock = (entry: { id: string; stimulusId: string | null }) =>
    entry.id === item.id || (setId !== null && entry.stimulusId === setId);
  const block = source.filter(inBlock).map((entry) => entry.id);
  const same = item.sectionId === input.toSectionId;
  const rest = (
    same ? source : await sectionEntries(tx, { ownerId, sectionId: input.toSectionId })
  ).filter((entry) => !block.includes(entry.id));

  // The step the teacher asked for, taken by the block as a whole.
  const from = source.findIndex((entry) => entry.id === item.id);
  const blockStart = source.findIndex(inBlock);
  const asked = Math.trunc(input.toIndex) || 0;
  let index = same ? blockStart + (asked - from) : asked;
  index = Math.min(Math.max(index, 0), rest.length);
  const splits = (at: number) =>
    at > 0 &&
    at < rest.length &&
    rest[at].stimulusId !== null &&
    rest[at - 1].stimulusId === rest[at].stimulusId;
  const down = same && asked > from;
  while (splits(index)) index += down ? 1 : -1;

  const target = rest.map((entry) => entry.id);
  target.splice(index, 0, ...block);
  await writeSectionOrder(tx, { ownerId, sectionId: input.toSectionId, itemIds: target });
  if (!same) {
    const left = await sectionItemIds(tx, { ownerId, sectionId: item.sectionId });
    await writeSectionOrder(tx, { ownerId, sectionId: item.sectionId, itemIds: left });
    await retitleFirstSection(tx, {
      ownerId,
      assessmentId: item.assessmentId,
      changed: new Set([item.sectionId, input.toSectionId]),
    });
  }
  await touchAssessment(tx, { ownerId, assessmentId: item.assessmentId });
  return ok();
}

/**
 * When the stimulus changed between the two versions of one item, the other items of that set
 * move to it too (those whose question is in the bank), so the set is still printed under one
 * stimulus.
 */
async function setPinsToUpdate(
  tx: AssessmentDb,
  input: {
    ownerId: string;
    assessmentId: string;
    itemId: string;
    fromVersionId: string;
    toVersionId: string;
  },
): Promise<{ id: string; versionId: string }[]> {
  const { ownerId } = input;
  const versions = await tx
    .select({ id: questionVersions.id, stimulusId: questionVersions.stimulusId })
    .from(questionVersions)
    .where(
      and(
        eq(questionVersions.ownerId, ownerId),
        inArray(questionVersions.id, [input.fromVersionId, input.toVersionId]),
      ),
    );
  const stimulusOf = (versionId: string) =>
    versions.find((version) => version.id === versionId)?.stimulusId ?? null;
  const from = stimulusOf(input.fromVersionId);
  const to = stimulusOf(input.toVersionId);
  if (from === null || to === null || from === to) return [];
  const rows = await tx
    .select({
      id: assessmentItems.id,
      questionId: assessmentItems.questionId,
    })
    .from(assessmentItems)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, assessmentItems.questionVersionId),
        eq(questionVersions.ownerId, assessmentItems.ownerId),
      ),
    )
    .where(
      and(
        eq(assessmentItems.assessmentId, input.assessmentId),
        eq(assessmentItems.ownerId, ownerId),
        eq(questionVersions.stimulusId, from),
      ),
    );
  const siblings = rows.filter((row) => row.id !== input.itemId);
  if (siblings.length === 0) return [];
  const current = await tx
    .select({ id: questions.id, versionId: questionVersions.id })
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
        inBank(ownerId),
        eq(questions.approvedVersionId, questions.currentVersionId),
        eq(questionVersions.stimulusId, to),
      ),
    );
  return siblings.flatMap((row) => {
    const next = current.find((candidate) => candidate.id === row.questionId);
    return next ? [{ id: row.id, versionId: next.versionId }] : [];
  });
}

/**
 * Moves the item's pin to the question's current version. Only while the question is in the bank
 * (not trashed, not unbanked, no new version awaiting its check): else `notBanked`.
 */
export async function updateItemToLatest(
  tx: AssessmentDb,
  input: { ownerId: string; itemId: string },
): Promise<Result<{ changed: boolean }, ItemFailure>> {
  const { ownerId } = input;
  const found = await lockItem(tx, input);
  if (!found.ok) return found;
  const item = found.data;
  const question = (
    await tx
      .select({
        currentVersionId: questions.currentVersionId,
        approvedVersionId: questions.approvedVersionId,
      })
      .from(questions)
      .where(and(eq(questions.id, item.questionId), inBank(ownerId)))
      .limit(1)
  ).at(0);
  if (!question?.currentVersionId) return err("notBanked");
  // A newer version that waits for its check is not offered yet.
  if (question.currentVersionId !== question.approvedVersionId) {
    return err("pendingCheck");
  }
  if (question.currentVersionId === item.questionVersionId) return ok({ changed: false });
  const pins = [
    { id: item.id, versionId: question.currentVersionId },
    ...(await setPinsToUpdate(tx, {
      ownerId,
      assessmentId: item.assessmentId,
      itemId: item.id,
      fromVersionId: item.questionVersionId,
      toVersionId: question.currentVersionId,
    })),
  ];
  for (const pin of pins) {
    await tx
      .update(assessmentItems)
      .set({ questionVersionId: pin.versionId, updatedAt: sql`now()` })
      .where(and(eq(assessmentItems.id, pin.id), eq(assessmentItems.ownerId, ownerId)));
  }
  const touched = await tx
    .selectDistinct({ sectionId: assessmentItems.sectionId })
    .from(assessmentItems)
    .where(
      and(
        eq(assessmentItems.ownerId, ownerId),
        inArray(
          assessmentItems.id,
          pins.map((pin) => pin.id),
        ),
      ),
    );
  for (const { sectionId } of touched) await gatherSets(tx, { ownerId, sectionId });
  await touchAssessment(tx, { ownerId, assessmentId: item.assessmentId });
  return ok({ changed: true });
}
