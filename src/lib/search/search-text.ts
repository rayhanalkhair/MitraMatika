// The text the bank search runs on: lower case, no accents, no LaTeX commands. Shared by every
// path that creates or changes a question's current version, and by the backfill, so the stored
// `questions.search_text` and a normalised query always speak the same alphabet.

/** Lower case, accents stripped, LaTeX commands and math delimiters removed, spaces collapsed. */
export function normaliseSearch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/\\[a-z]+/g, " ")
    .replace(/[$\\{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface SearchTextInput {
  // The version's searchable texts, as its question type lists them (versionSearchTexts).
  texts: readonly string[];
  // The learning objective (TP) codes of the question's topic.
  objectiveCodes: readonly string[];
}

/** The texts of a version plus the TP codes, normalised. */
export function buildSearchText(input: SearchTextInput): string {
  return normaliseSearch([...input.texts, ...input.objectiveCodes].join(" "));
}
