// The titles the app itself gives a section. Stored text, printed on the paper, so it is Indonesian
// whatever the teacher's language is.
import { questionTypes, type BuiltQuestionType } from "@/features/question-types";
import { createStaticTranslator } from "@/lib/i18n/translator";

const label = createStaticTranslator("generate.types", "id");
const titleFor = (kind: string) => `A. ${kind}`;
const MIXED = titleFor("Soal");
const APP_TITLES: ReadonlySet<string> = new Set([
  MIXED,
  ...(Object.keys(questionTypes) as BuiltQuestionType[]).map((type) =>
    titleFor(label(type)),
  ),
]);

/** Whether the app wrote this title (the teacher may have typed any other). */
export const isAppSectionTitle = (title: string) => APP_TITLES.has(title);

/** The app's title for a section holding questions of these types. */
export function appSectionTitle(types: readonly BuiltQuestionType[]): string {
  const kinds = [...new Set(types)];
  return kinds.length === 1 ? titleFor(label(kinds[0])) : MIXED;
}
