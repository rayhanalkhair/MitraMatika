import type { TrashQuery } from "../schema/trash-query";

export const TRASH_PATH = "/trash";

const FILTER_KEYS = ["q", "kind", "from", "to"] as const;

export const hasTrashFilters = (query: TrashQuery) =>
  FILTER_KEYS.some((key) => query[key] !== undefined);

/** The trash with `patch` applied; any change goes back to page 1 unless it names a page. */
export function trashHref(query: TrashQuery, patch: Partial<TrashQuery> = {}): string {
  const next: TrashQuery = { ...query, page: 1, ...patch };
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = next[key];
    if (value !== undefined) params.set(key, value);
  }
  if (next.sort !== "newest") params.set("sort", next.sort);
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `${TRASH_PATH}?${text}` : TRASH_PATH;
}
