// Pure helpers for the topic picker. No server imports: client components use this module, so it
// may only import TYPES from the repository.
import { DEFAULT_GRADE, GRADES, parseGrade, type Grade } from "@/lib/grades";
import type { TopicWithObjectives } from "./repository";

type ParamValue = string | string[] | undefined;

const first = (value: ParamValue): string | undefined =>
  Array.isArray(value) ? value[0] : value;

// A grade is available when the catalogue has topics for it. A URL without one, or naming an
// unavailable one, shows grade 8, else the first available grade.
export function parsePickerParams(
  raw: { grade?: ParamValue; topic?: ParamValue },
  topics: readonly { stableKey: string; grade: Grade }[],
): { grade: Grade; topicKey: string | null; requestedGrade: Grade | null } {
  const requestedGrade = parseGrade(first(raw.grade));
  const available = GRADES.filter((grade) => topics.some((t) => t.grade === grade));
  const grade =
    [requestedGrade, DEFAULT_GRADE, ...available].find(
      (candidate): candidate is Grade =>
        candidate !== null && available.includes(candidate),
    ) ?? DEFAULT_GRADE;
  const key = first(raw.topic);
  const topicKey =
    key !== undefined && topics.some((t) => t.grade === grade && t.stableKey === key)
      ? key
      : null;
  return { grade, topicKey, requestedGrade };
}

// A request stored before the catalogue moved its topic to another grade names the old grade: a
// link built from it must open the grade that has the topic now.
export function topicGradeNow(
  grade: Grade,
  stableKey: string,
  topics: readonly { stableKey: string; grade: Grade }[],
): Grade {
  const grades = topics.filter((t) => t.stableKey === stableKey).map((t) => t.grade);
  return grades.length === 1 ? grades[0] : grade;
}

type Searchable = Pick<
  TopicWithObjectives,
  "title" | "scopeNotes" | "element" | "objectives"
>;

function haystack(topic: Searchable): string {
  return [
    topic.title,
    topic.scopeNotes,
    topic.element.name,
    ...topic.objectives.map((o) => o.text),
  ]
    .join("\n")
    .toLowerCase();
}

// Every word of the query must occur somewhere in the topic (title, scope notes, element name or
// any objective text); an empty query matches everything. Order is preserved.
export function filterTopics<T extends Searchable>(
  topics: readonly T[],
  query: string,
): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...topics];
  return topics.filter((topic) => {
    const text = haystack(topic);
    return words.every((word) => text.includes(word));
  });
}

export interface ElementGroup<T> {
  element: { code: string; name: string };
  topics: T[];
}

export function groupByElement<T extends { element: { code: string; name: string } }>(
  topics: readonly T[],
): ElementGroup<T>[] {
  const groups = new Map<string, ElementGroup<T>>();
  for (const topic of topics) {
    const existing = groups.get(topic.element.code);
    if (existing) {
      existing.topics.push(topic);
    } else {
      groups.set(topic.element.code, {
        element: { code: topic.element.code, name: topic.element.name },
        topics: [topic],
      });
    }
  }
  return [...groups.values()];
}

export function pickerHref(grade: Grade, topicKey: string | null): string {
  const base = `/generate?grade=${String(grade)}`;
  return topicKey === null ? base : `${base}&topic=${encodeURIComponent(topicKey)}`;
}
