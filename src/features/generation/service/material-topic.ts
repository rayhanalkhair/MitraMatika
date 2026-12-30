import { and, eq } from "drizzle-orm";
import { createCurriculumRepository } from "@/features/curriculum";
import { materialSections } from "@/lib/db/schema";
import type { Grade } from "@/lib/grades";
import type { MaterialSelection } from "../schema/material-selection";
import { isRelevant, rankPages, relevanceOf, topicQuery } from "./material-context";
import { resolveMaterialSelection, type SelectedPage } from "./material-selection";
import type { AnyDb } from "./persist";

export interface MaterialTopic {
  stableKey: string;
  title: string;
  element: string;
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

/**
 * The active topic of the chosen grade a material selection is about, or null. First the topic most of the
 * allowed pages are linked to (a tie goes to the earliest page). Without a link, the topic whose
 * text matches the pages (a sample of a long selection) best among those passing the generator's relevance floor, so a topic
 * suggested here is not refused as unrelated when the request is made. Owner-scoped like
 * `resolveMaterialSelection`: an unknown, trashed or foreign material gives null.
 */
export async function findMaterialTopic(
  db: AnyDb,
  input: { ownerId: string; selection: MaterialSelection; grade: Grade },
): Promise<MaterialTopic | null> {
  const resolved = await resolveMaterialSelection(db, input);
  if (!resolved.ok) return null;
  const { materialId, pages } = resolved.data;
  const catalogue = await createCurriculumRepository(db).listTopics(input.grade);
  const byId = new Map(catalogue.map((topic) => [topic.id, topic]));

  // Insertion order is page order, so the first of the most voted is the earliest.
  const votes = new Map<string, number>();
  const linked = await linkedTopicIds(db, {
    ownerId: input.ownerId,
    materialId,
    pages,
  });
  for (const id of linked) {
    if (id && byId.has(id)) votes.set(id, (votes.get(id) ?? 0) + 1);
  }
  let best: { id: string; score: number } | null = null;
  for (const [id, score] of votes) {
    if (!best || score > best.score) best = { id, score };
  }

  if (!best) {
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
  }

  const topic = best ? byId.get(best.id) : undefined;
  return topic
    ? { stableKey: topic.stableKey, title: topic.title, element: topic.element.name }
    : null;
}
