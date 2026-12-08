/**
 * Per-type dispatch: `cases` needs one entry for every member of the union, so a new question type
 * fails the type check everywhere it is not wired yet.
 */
export function matchType<V extends { type: string }, R>(
  value: V,
  cases: { [K in V["type"]]: (value: Extract<V, { type: K }>) => R },
): R {
  const handler = cases[value.type as V["type"]] as (value: V) => R;
  return handler(value);
}
