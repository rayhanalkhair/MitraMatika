import { useTranslations } from "next-intl";
import { keyRuleSentence, type AnswerRules } from "@/lib/answer-rules";

/** The rule under an answer, as the printed key words it: always Indonesian, like the paper. */
export function AnswerRuleLine({
  rules,
  unit,
  sayNone = false,
}: {
  rules?: AnswerRules | null;
  unit?: string | null;
  /** Beside a version that has a rule, having none is said too. */
  sayNone?: boolean;
}) {
  const t = useTranslations("answerRules.kinds");
  const sentence = keyRuleSentence(rules ?? null, unit);
  if (!sentence && !sayNone) return null;
  return (
    <p lang={sentence ? "id" : undefined} className="text-sm text-muted-foreground">
      {sentence ?? t("none")}
    </p>
  );
}
