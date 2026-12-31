import { useLocale, useTimeZone, useTranslations } from "next-intl";
import Link from "next/link";
import { ArrowLeft, History } from "lucide-react";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import type { OwnCheck as Check } from "@/features/review";
import { CurriculumPanel } from "@/features/review/ui/CurriculumPanel";
import { OwnCheck } from "@/features/review/ui/OwnCheck";
import { formatBankDate } from "@/lib/format-date";
import { DEFAULT_TIMEZONE } from "@/lib/timezone-shared";
import type { BankQuestion } from "@/features/bank/service/bank";
import { TrashQuestionButton } from "@/features/trash/ui/TrashQuestionButton";
import { BankCard } from "./BankCard";

export function BankDetail({
  bankQuestion,
  saved = false,
  check,
}: {
  bankQuestion: BankQuestion;
  /** Just written by the teacher: say so. */
  saved?: boolean;
  /** The background check of a question the teacher wrote. */
  check?: Check;
}) {
  const t = useTranslations("bank");
  const view = { locale: useLocale(), timeZone: useTimeZone() ?? DEFAULT_TIMEZONE };
  return (
    <PageContainer className="flex flex-col">
      <div>
        <Link
          href="/question-bank"
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {t("back")}
        </Link>
        <PageHeader
          title={t("detailHeading")}
          description={t("savedOn", {
            date: formatBankDate(bankQuestion.bankedAt, view),
          })}
        />
        <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-1">
          <Link
            href={`/question-bank/${bankQuestion.question.questionId}/history`}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary hover:underline"
          >
            <History aria-hidden="true" className="size-4" />
            {t("historyLink")}
          </Link>
          <TrashQuestionButton
            questionId={bankQuestion.question.questionId}
            topic={bankQuestion.curriculum?.topicTitle ?? t("questionHeading")}
            afterTrash="/question-bank"
          />
        </div>
      </div>
      {saved && (
        <p
          role="status"
          className="mb-4 rounded-lg border bg-accent/60 p-3 text-sm font-medium"
        >
          {t("savedNotice")}
        </p>
      )}
      {bankQuestion.curriculum && (
        <div className="mb-6">
          <CurriculumPanel curriculum={bankQuestion.curriculum} />
        </div>
      )}
      {check && check.state !== "none" && (
        <div className="mb-4">
          <OwnCheck
            questionId={bankQuestion.question.questionId}
            versionId={bankQuestion.question.versionId}
            rowVersion={bankQuestion.question.rowVersion}
            check={check}
          />
        </div>
      )}
      <BankCard question={bankQuestion.question} heading={t("questionHeading")} />
    </PageContainer>
  );
}
