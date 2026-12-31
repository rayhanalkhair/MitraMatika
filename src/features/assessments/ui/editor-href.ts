import { z } from "zod";
import type { BankQuery } from "@/features/bank";
import { bankParams } from "@/features/bank/ui/bank-href";

export const EDITOR_TABS = ["questions", "details", "scoring", "approval"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];

const tabSchema = z.enum(EDITOR_TABS).catch("questions");

/** The tab a `?tab=` value names; the questions when it names none. */
export const parseTab = (value: unknown): EditorTab => tabSchema.parse(value);

/**
 * A link within the editor. `pick` opens the picker for that section with the bank view `query`;
 * `since` keeps the offer of the questions banked since then.
 */
export function editorHref(
  basePath: string,
  {
    tab = "questions",
    pick,
    query,
    since,
  }: { tab?: EditorTab; pick?: string; query?: BankQuery; since?: string },
): string {
  const params = new URLSearchParams(query ? bankParams(query) : undefined);
  if (tab !== "questions") params.set("tab", tab);
  if (pick !== undefined) params.set("pick", pick);
  if (since !== undefined) params.set("since", since);
  const text = params.toString();
  return text ? `${basePath}?${text}` : basePath;
}
