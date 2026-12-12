// The body of a menjodohkan: numbered premises beside lettered responses. The pairs are the answer,
// so they stay in the card's key fold.
import { useTranslations } from "next-intl";
import { useId } from "react";
import { MathText } from "@/components/math/MathText";
import { responseLabel } from "@/lib/question-types";
import type { ReviewMatchingQuestion } from "../../service/review";

type Content = Pick<ReviewMatchingQuestion, "premises" | "responses">;

export function MatchingColumns({
  question,
  compact = false,
}: {
  question: Content;
  compact?: boolean;
}) {
  const t = useTranslations("review.matching");
  const base = useId();
  const columns = [
    {
      id: `${base}-premises`,
      heading: t("premises"),
      entries: question.premises.map((premise, i) => ({
        label: String(i + 1),
        textMd: premise.textMd,
      })),
    },
    {
      id: `${base}-responses`,
      heading: t("responses"),
      entries: question.responses.map((textMd, i) => ({
        label: responseLabel(i),
        textMd,
      })),
    },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-sm text-muted-foreground">{t("instruction")}</p>
      <div className="grid grid-cols-2 items-start gap-3">
        {columns.map((column) => (
          <div key={column.id} className="flex min-w-0 flex-col gap-1">
            <p id={column.id} className="text-sm font-medium text-muted-foreground">
              {column.heading}
            </p>
            <ol aria-labelledby={column.id} className="flex min-w-0 flex-col gap-2">
              {column.entries.map((entry) => (
                <li
                  key={entry.label}
                  className={`flex min-w-0 gap-2 rounded-lg border px-2 py-2 ${compact ? "text-sm" : ""}`}
                >
                  <span className="font-semibold text-primary">{entry.label}.</span>
                  <MathText
                    text={entry.textMd}
                    className="min-w-0 overflow-x-auto break-words"
                  />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}
