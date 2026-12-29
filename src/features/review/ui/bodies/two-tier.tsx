// The body of a two-tier question: the answer options, then the reason options, each labelled.
import { useTranslations } from "next-intl";
import type { ReviewTwoTierQuestion } from "../../service/review";
import { McMistakes, McOptions } from "./mc";

type Content = Pick<ReviewTwoTierQuestion, "options" | "correctLabel" | "reason">;

export function TwoTierOptions({
  question,
  compact = false,
  showKey = true,
}: {
  question: Content;
  compact?: boolean;
  showKey?: boolean;
}) {
  const t = useTranslations("review.twoTier");
  const tiers = [
    { name: t("answer"), tier: question },
    { name: t("reason"), tier: question.reason },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {tiers.map(({ name, tier }) => (
        <div key={name} className="flex min-w-0 flex-col gap-1">
          {/* The list carries the same name for a screen reader. */}
          <p aria-hidden="true" className="text-sm font-medium text-muted-foreground">
            {name}
          </p>
          <McOptions question={tier} compact={compact} showKey={showKey} label={name} />
        </div>
      ))}
    </div>
  );
}

/** The mistake notes of both tiers; nothing for a tier without notes. */
export function TwoTierMistakes({
  question,
  inline = false,
}: {
  question: Content;
  inline?: boolean;
}) {
  const t = useTranslations("review.twoTier");
  return (
    <>
      <McMistakes question={question} inline={inline} />
      <McMistakes
        question={question.reason}
        inline={inline}
        title={t("reasonMistakes")}
      />
    </>
  );
}
