import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { requireAllowedUser } from "@/features/auth";
import { getCurriculum } from "@/features/curriculum";
import { UnavailableNotice } from "@/features/curriculum/ui/UnavailableNotice";
import { NewQuestionForm } from "@/features/review/ui/NewQuestionForm";
import { loadAnswerDefaults } from "@/features/settings";
import { GRADES } from "@/lib/grades";
import { logger } from "@/lib/logger";

// Saving starts the job runner after its action (lib/jobs/trigger.ts).
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("review.own");
  return { title: t("title") };
}

// Null when the catalogue cannot be read; empty when no curriculum is active.
async function loadTopics() {
  try {
    const curriculum = getCurriculum();
    const perGrade = await Promise.all(
      GRADES.map((grade) => curriculum.listTopics(grade)),
    );
    return perGrade.flat().map((topic) => ({
      id: topic.id,
      grade: topic.grade,
      title: topic.title,
      element: topic.element.name,
    }));
  } catch (error) {
    logger.error(
      { module: "review", err: error instanceof Error ? error.name : "unknown" },
      "review: could not load the curriculum",
    );
    return null;
  }
}

export default async function NewQuestionPage() {
  const { userId } = await requireAllowedUser();
  const [topics, answerDefaults] = await Promise.all([
    loadTopics(),
    loadAnswerDefaults(userId),
  ]);
  const t = await getTranslations("review.own");
  const bankT = await getTranslations("bank");
  return (
    <PageContainer className="flex flex-col">
      <div>
        <Link
          href="/question-bank"
          className="mb-3 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          {bankT("back")}
        </Link>
        <PageHeader title={t("title")} description={t("description")} />
      </div>
      {topics && topics.length > 0 ? (
        <NewQuestionForm topics={topics} answerDefaults={answerDefaults} />
      ) : (
        <UnavailableNotice kind={topics ? "empty" : "error"} />
      )}
    </PageContainer>
  );
}
