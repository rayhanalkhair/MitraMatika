// The body of a PG kompleks: one table row per statement or option, with a column to tick for each
// answer. The key marks its column only once the card's key fold is open.
import { useTranslations } from "next-intl";
import { Check, ChevronDown } from "lucide-react";
import { MathText } from "@/components/math/MathText";
import { statementLabel } from "@/lib/question-types";
import type { ReviewComplexChoiceQuestion } from "../../service/review";

type Content = Pick<ReviewComplexChoiceQuestion, "variant" | "statements">;

export function ComplexStatements({
  question,
  showKey = true,
  compact = false,
}: {
  question: Content;
  // The review card hides the key until "Kunci dan pembahasan" is opened.
  showKey?: boolean;
  compact?: boolean;
}) {
  const t = useTranslations("review.complexChoice");
  const { variant, statements } = question;
  const multi = variant === "multi_select";
  const columns: { value: boolean; label: string }[] = multi
    ? [{ value: true, label: t("chosen") }]
    : variant === "agree"
      ? [
          { value: true, label: t("agree") },
          { value: false, label: t("disagree") },
        ]
      : [
          { value: true, label: t("true") },
          { value: false, label: t("false") },
        ];
  // A phone gives the statement the width, so its numbers and short formulas stay whole.
  const cell = `border px-1.5 py-2 sm:px-2 ${compact ? "text-sm" : ""}`;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {multi && <p className="text-sm text-muted-foreground">{t("instruction")}</p>}
      <table className="w-full table-fixed border-collapse text-left">
        <thead>
          <tr className="text-sm text-muted-foreground">
            <th scope="col" className={`${cell} font-medium`}>
              {multi ? t("option") : t("statement")}
            </th>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={`${cell} w-13 text-center text-xs font-medium break-words sm:w-18`}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {statements.map((statement, index) => (
            <tr key={index}>
              <th scope="row" className={`${cell} align-top font-normal`}>
                <span className="flex min-w-0 gap-1 sm:gap-2">
                  <span className="font-semibold text-primary">
                    {statementLabel(variant, index)}.
                  </span>
                  <MathText text={statement.textMd} className="min-w-0 break-words" />
                </span>
              </th>
              {columns.map((column) => {
                const keyed = showKey && statement.correct === column.value;
                return (
                  <td
                    key={column.label}
                    className={`${cell} text-center align-middle ${keyed ? "bg-success-soft" : ""}`}
                  >
                    {keyed ? (
                      <span
                        data-marked={String(column.value)}
                        className="inline-flex text-success-foreground"
                      >
                        <Check aria-hidden="true" className="size-5" />
                        <span className="sr-only">{t("key")}</span>
                      </span>
                    ) : (
                      <span
                        aria-hidden="true"
                        className="inline-block size-4 rounded-sm border border-input"
                      />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The typical mistake behind each wrong statement; nothing when there are no notes. */
export function ComplexMistakes({
  question,
  inline = false,
}: {
  question: Content;
  // Inside the card's key fold: a labelled list, not a second fold.
  inline?: boolean;
}) {
  const t = useTranslations("review.complexChoice");
  const noted = question.statements.flatMap((statement, index) =>
    statement.mistakeMd && !statement.correct
      ? [{ label: statementLabel(question.variant, index), note: statement.mistakeMd }]
      : [],
  );
  if (noted.length === 0) return null;
  const list = (
    <ul className="flex flex-col gap-2 text-sm">
      {noted.map(({ label, note }) => (
        <li key={label} className="flex min-w-0 gap-2">
          <span className="font-semibold text-primary">{label}.</span>
          <MathText text={note} className="min-w-0 break-words" />
        </li>
      ))}
    </ul>
  );
  if (inline) {
    return (
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm font-medium text-muted-foreground">{t("mistakes")}</p>
        {list}
      </div>
    );
  }
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-sm font-medium text-primary">
        {t("mistakes")}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="mt-2">{list}</div>
    </details>
  );
}
