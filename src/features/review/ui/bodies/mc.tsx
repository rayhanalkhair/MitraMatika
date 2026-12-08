// The option list of a pilihan ganda question: full size on the review card, compact in the
// before/after comparison.
import { useTranslations } from "next-intl";
import { ChevronDown, CircleCheck } from "lucide-react";
import { MathText } from "@/components/math/MathText";
import type { ReviewQuestion } from "../../service/review";

export function McOptions({
  question,
  compact = false,
}: {
  question: Pick<ReviewQuestion, "options" | "correctLabel">;
  compact?: boolean;
}) {
  const t = useTranslations("review");
  return (
    <ol
      aria-label={t("optionsLabel")}
      className={compact ? "flex flex-col gap-1.5 text-sm" : "flex flex-col gap-2"}
    >
      {question.options.map((option) => {
        const isKey = option.label === question.correctLabel;
        const keyed = isKey ? "border-success bg-success-soft" : "bg-background";
        return compact ? (
          <li
            key={option.label}
            className={`flex min-w-0 gap-2 rounded-md border px-2 py-1.5 ${keyed}`}
          >
            <span className="font-semibold text-primary">{option.label}.</span>
            <MathText text={option.textMd} className="min-w-0 break-words" />
            {isKey && (
              <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-success-foreground">
                <CircleCheck aria-hidden="true" className="size-4" />
                <span className="sr-only">{t("keyLabel")}</span>
              </span>
            )}
          </li>
        ) : (
          <li
            key={option.label}
            className={`flex min-w-0 flex-col gap-1 rounded-lg border p-3 ${keyed}`}
          >
            <div className="flex min-w-0 gap-2">
              <span className="font-heading font-semibold text-primary">
                {option.label}.
              </span>
              <MathText
                text={option.textMd}
                className="min-w-0 overflow-x-auto break-words"
              />
            </div>
            {isKey && (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success-foreground">
                <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                {t("keyLabel")}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The typical mistake behind each wrong option, folded; nothing when there are no notes. */
export function McMistakes({
  question,
}: {
  question: Pick<ReviewQuestion, "options" | "correctLabel">;
}) {
  const t = useTranslations("review");
  const noted = question.options.filter(
    (option) => option.mistakeMd && option.label !== question.correctLabel,
  );
  if (noted.length === 0) return null;
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium text-primary">
        {t("mistakesSummary")}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <ul className="mt-2 flex flex-col gap-2 text-sm">
        {noted.map((option) => (
          <li key={option.label} className="flex min-w-0 gap-2">
            <span className="font-semibold text-primary">{option.label}.</span>
            <MathText text={option.mistakeMd ?? ""} className="min-w-0 break-words" />
          </li>
        ))}
      </ul>
    </details>
  );
}
