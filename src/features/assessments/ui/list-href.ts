import type { AssessmentQuery } from "../schema/list-query";

export const ASSESSMENTS_PATH = "/assessment-builder";

const FILTER_KEYS = ["q", "kind", "grade", "status"] as const;

export const hasAssessmentFilters = (query: AssessmentQuery) =>
  FILTER_KEYS.some((key) => query[key] !== undefined);

/** The list with `patch` applied; any change goes back to page 1 unless it names a page. */
export function assessmentsHref(
  query: AssessmentQuery,
  patch: Partial<AssessmentQuery> = {},
): string {
  const next: AssessmentQuery = { ...query, page: 1, ...patch };
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = next[key];
    if (value !== undefined) params.set(key, String(value));
  }
  if (next.page > 1) params.set("page", String(next.page));
  const text = params.toString();
  return text ? `${ASSESSMENTS_PATH}?${text}` : ASSESSMENTS_PATH;
}
