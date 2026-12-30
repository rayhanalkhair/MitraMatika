import { and, eq } from "drizzle-orm";
import { createCurriculumRepository } from "@/features/curriculum";
import { materialSections } from "@/lib/db/schema";
import { GRADES, type Grade } from "@/lib/grades";
import type { MaterialSelection } from "../schema/material-selection";
import { isRelevant, rankPages, relevanceOf, topicQuery } from "./material-context";
import { resolveMaterialSelection, type SelectedPage } from "./material-selection";
import type { AnyDb } from "./persist";

export interface MaterialTopic {
  stableKey: string;
  title: string;
  element: string;
}

export interface MaterialTopicMatch {
  topic: MaterialTopic | null;
  // The chapters' topic when it belongs to another grade than the chosen one.
  elsewhere: { grade: Grade; title: string } | null;
}

// Every topic is matched against every page read, so a long selection is sampled: 100 pages take
// under a second locally, 300 took up to two.
const MAX_MATCHED_PAGES = 100;

// At most `count` of the items, spread evenly from the first to near the last.
const evenSample = <T>(items: readonly T[], count: number): readonly T[] =>
  items.length <= count
    ? items
    : Array.from(
        { length: count },
        (_, i) => items[Math.floor((i * items.length) / count)],
      );

// The topic each page's chapter is linked to; a subsection without one takes its chapter's.
async function linkedTopicIds(
  db: AnyDb,
  input: { ownerId: string; materialId: string; pages: SelectedPage[] },
): Promise<(string | null)[]> {
  const sections = new Map(
    (
      await db
        .select({
          id: materialSections.id,
          parentId: materialSections.parentId,
          topicId: materialSections.topicId,
        })
        .from(materialSections)
        .where(
          and(
            eq(materialSections.materialId, input.materialId),
            eq(materialSections.ownerId, input.ownerId),
          ),
        )
    ).map((section) => [section.id, section]),
  );
  return input.pages.map((page) => {
    let section = sections.get(page.sectionId ?? "");
    const seen = new Set<string>();
    while (section && !section.topicId && !seen.has(section.id)) {
      seen.add(section.id);
      section = sections.get(section.parentId ?? "");
    }
    return section?.topicId ?? null;
  });
}

// The ids, most linked pages first; a tie goes to the earliest page.
function byVotes(ids: readonly (string | null)[]): string[] {
  // Insertion order is page order and the sort is stable.
  const votes = new Map<string, number>();
  for (const id of ids) {
    if (id) votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  return [...votes].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/**
 * The active topic of the chosen grade a material selection is about. First the topic most of the
 * allowed pages are linked to. Pages linked only to topics outside this grade give none, and name
 * the linked topic's grade: their text is not guessed from. Without any link, the topic whose text
 * matches the pages (a sample of a long selection) best among those passing the generator's
 * relevance floor, so a topic suggested here is not refused as unrelated when the request is made.
 * Owner-scoped like `resolveMaterialSelection`: an unknown, trashed or foreign material gives none.
 */
export async function matchMaterialTopic(
  db: AnyDb,
  input: { ownerId: string; selection: MaterialSelection; grade: Grade },
): Promise<MaterialTopicMatch> {
  const none: MaterialTopicMatch = { topic: null, elsewhere: null };
  const resolved = await resolveMaterialSelection(db, input);
  if (!resolved.ok) return none;
  const { materialId, pages } = resolved.data;
  const curriculum = createCurriculumRepository(db);
  const catalogue = await curriculum.listTopics(input.grade);
  const byId = new Map(catalogue.map((topic) => [topic.id, topic]));
  const found = (topic: (typeof catalogue)[number]): MaterialTopicMatch => ({
    topic: {
      stableKey: topic.stableKey,
      title: topic.title,
      element: topic.element.name,
    },
    elsewhere: null,
  });

  const linked = byVotes(
    await linkedTopicIds(db, { ownerId: input.ownerId, materialId, pages }),
  );
  if (linked.length > 0) {
    const here = linked.find((id) => byId.has(id));
    const topic = here === undefined ? undefined : byId.get(here);
    if (topic) return found(topic);
    const others = (
      await Promise.all(GRADES.map((grade) => curriculum.listTopics(grade)))
    ).flat();
    const other = linked
      .map((id) => others.find((topic) => topic.id === id))
      .find((topic) => topic !== undefined);
    return {
      topic: null,
      elsewhere: other ? { grade: other.grade, title: other.title } : null,
    };
  }

  let best: { id: string; score: number } | null = null;
  const pageIds = evenSample(pages, MAX_MATCHED_PAGES).map((page) => page.id);
  for (const { id } of catalogue) {
    const ranked = await rankPages(db, {
      ownerId: input.ownerId,
      materialId,
      pageIds,
      query: await topicQuery(db, id),
    });
    if (!ranked.some(isRelevant)) continue;
    const score = ranked.reduce((sum, page) => sum + relevanceOf(page), 0);
    if (!best || score > best.score) best = { id, score };
  }
  const topic = best ? byId.get(best.id) : undefined;
  return topic ? found(topic) : none;
}

/** `matchMaterialTopic`, the chosen grade's topic only. */
export async function findMaterialTopic(
  db: AnyDb,
  input: { ownerId: string; selection: MaterialSelection; grade: Grade },
): Promise<MaterialTopic | null> {
  return (await matchMaterialTopic(db, input)).topic;
}
