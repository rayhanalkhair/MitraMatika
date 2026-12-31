import type { HistoryQuery } from "../schema/history-query";

export const HISTORY_PATH = "/solve/history";

const FILTER_KEYS = ["q", "status", "kind", "from", "to"] as const;

export const hasHistoryFilters = (query: HistoryQuery) =>
  FILTER_KEYS.some((key) => query[key] !== undefined);

/** The history with `patch` applied; any change goes back to page 1 unless it names a page. */
export function historyHref(
  query: HistoryQuery,
  patch: Partial<HistoryQuery> = {},
): string {
  const next: HistoryQuery = { ...query, page: 1, ...patch };
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = next[key];
    if (value !== undefined) params.set(key, value);
  }
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `${HISTORY_PATH}?${text}` : HISTORY_PATH;
}
