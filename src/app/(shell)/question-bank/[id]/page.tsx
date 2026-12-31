import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BankDetail } from "@/features/bank/ui/BankDetail";
import { getBankQuestion } from "@/features/bank";
import { getOwnCheck } from "@/features/review";
import { requireAllowedUser } from "@/features/auth";
import { picturesLeftToday } from "@/features/generation";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";
import { isUuid } from "@/lib/jobs/status";

// "Periksa lagi" starts the job runner after its action (lib/jobs/trigger.ts).
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("bank");
  return { title: t("detailTitle") };
}

export default async function BankQuestionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string | string[] }>;
}) {
  const user = await requireAllowedUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  // Teachers cannot read the usage records: the count is read on the service connection.
  const picturesLeft = await picturesLeftToday(getDb(), {
    ownerId: user.userId,
    now: new Date(),
  });
  // Unknown, foreign, unbanked, rejected and stale ids all come back null.
  const bankQuestion = await runAsUser(getDb(), user.userId, (tx) =>
    getBankQuestion(tx, { ownerId: user.userId, questionId: id, picturesLeft }),
  );
  if (!bankQuestion) notFound();

  const check = bankQuestion.question.own
    ? await runAsUser(getDb(), user.userId, (tx) =>
        getOwnCheck(tx, { ownerId: user.userId, questionId: id, now: new Date() }),
      )
    : undefined;

  const { saved } = await searchParams;
  return <BankDetail bankQuestion={bankQuestion} saved={saved === "1"} check={check} />;
}
