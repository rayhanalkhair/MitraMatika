// The body of an uraian: the space a student writes in, and in the key fold what the teacher
// looks for. The model answer is the card's answer.
import { useTranslations } from "next-intl";
import { MathText } from "@/components/math/MathText";
import type { ReviewEssayQuestion } from "../../service/review";

export function EssayBlank() {
  const t = useTranslations("review.essay");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-sm text-muted-foreground">{t("blank")}</p>
      <span aria-hidden="true" className="h-6 border-b border-input" />
      <span aria-hidden="true" className="h-6 border-b border-input" />
    </div>
  );
}

export function EssayKeyPoints({
  question,
}: {
  question: Pick<ReviewEssayQuestion, "keyPoints">;
}) {
  const t = useTranslations("review.essay");
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="text-sm font-medium text-muted-foreground">{t("keyPoints")}</p>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {question.keyPoints.map((point, index) => (
          <li key={index} className="min-w-0 break-words">
            <MathText text={point} />
          </li>
        ))}
      </ul>
    </div>
  );
}
