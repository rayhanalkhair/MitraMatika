// The body of an isian singkat: the answer line a student would fill, and in the key fold the
// other forms that count.
import { useTranslations } from "next-intl";
import { MathText } from "@/components/math/MathText";
import { paperUnitNote } from "@/lib/answer-rules";
import type { ReviewShortAnswerQuestion } from "../../service/review";

export function ShortAnswerBlank({
  question,
}: {
  question: Pick<ReviewShortAnswerQuestion, "hitungan" | "unit" | "answerRules">;
}) {
  const t = useTranslations("review.shortAnswer");
  const note = paperUnitNote(question.answerRules ?? null, question.unit);
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {question.hitungan && (
        <p className="text-sm text-muted-foreground">{t("working")}</p>
      )}
      <p className="flex min-w-0 items-baseline gap-2 text-sm">
        <span className="font-medium text-muted-foreground">{t("blank")}:</span>
        <span aria-hidden="true" className="h-5 w-40 border-b border-input" />
        {note ? (
          <span lang="id" className="whitespace-nowrap">
            {note}
          </span>
        ) : (
          question.unit && <MathText text={question.unit} />
        )}
      </p>
    </div>
  );
}

export function ShortAnswerAccepted({
  question,
}: {
  question: Pick<ReviewShortAnswerQuestion, "accepted">;
}) {
  const t = useTranslations("review.shortAnswer");
  if (question.accepted.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-sm font-medium text-muted-foreground">{t("accepted")}</p>
      <ul className="flex flex-wrap gap-2 text-sm">
        {question.accepted.map((form) => (
          <li key={form} className="min-w-0 rounded-md border px-2 py-1 break-words">
            <MathText text={form} />
          </li>
        ))}
      </ul>
    </div>
  );
}
