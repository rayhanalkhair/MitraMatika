// The layout model of a pilihan ganda beralasan item: each tier is laid out like the options of a
// pilihan ganda, the reasons under their own label; the two tiers share the points (D-053).
import type { OptionLabel } from "@/lib/question-types";
import { mcLayout, type McExportVersion, type McLayout } from "./mc";

/** The content of one pinned two-tier version. */
export interface TwoTierExportVersion extends Omit<McExportVersion, "type"> {
  type: "two_tier";
  reason: { options: McExportVersion["options"]; correctLabel: OptionLabel };
}

export interface TwoTierLayout {
  type: "two_tier";
  answerTier: McLayout;
  reasonTier: McLayout;
  /** The answer as the key prints it: both letters. */
  answerMd: string;
}

/** An item of the document model with this layout. */
export type TwoTierItem = TwoTierLayout & { number: number };

/** Printed above the reasons. */
export const REASON_LABEL = "Alasan:";

export function twoTierLayout(version: TwoTierExportVersion): TwoTierLayout {
  const tier = (content: Pick<McExportVersion, "options" | "correctLabel">) =>
    mcLayout({
      type: "multiple_choice",
      stemMd: version.stemMd,
      steps: [],
      explanationMd: "",
      ...content,
    });
  return {
    type: version.type,
    answerTier: tier(version),
    reasonTier: tier(version.reason),
    answerMd: `${version.correctLabel ?? ""}, alasan ${version.reason.correctLabel}`,
  };
}

/** What the key says each tier is worth: half. */
export function twoTierShare(points: number): string {
  const share = Math.round((points / 2) * 100) / 100;
  return `${String(share).replace(".", ",")} poin per tingkat`;
}

/** The Markdown the paper prints under the stem. */
export const twoTierBodyMarkdown = (item: TwoTierLayout): string[] =>
  [item.answerTier, item.reasonTier].flatMap((tier) =>
    (tier.options ?? []).map((option) => option.textMd),
  );

/** The reason as the solutions print it, under the answer. */
export function reasonLines(item: TwoTierLayout): string[] {
  const { options, answerMd } = item.reasonTier;
  const key = options?.find((option) => option.label === answerMd);
  return [`${REASON_LABEL} ${answerMd}. ${key?.textMd ?? ""}`];
}
