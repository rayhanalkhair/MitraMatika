"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { usePictureControl } from "@/features/review/ui/PictureControl";
import { QuestionCard } from "@/features/review/ui/QuestionCard";
import { useRegenerateControl } from "@/features/review/ui/RegenerateControl";
import type { ReviewQuestion } from "@/features/review";

/** The saved question, read-only, with what can still be done from the bank. */
export function BankCard({
  question,
  heading,
}: {
  question: ReviewQuestion;
  heading: string;
}) {
  const router = useRouter();
  const onSettled = useCallback(() => {
    router.refresh();
  }, [router]);
  const picture = usePictureControl({ question, enabled: true, onSettled });
  // A version the checks contradicted sends the question back to review and out of the bank, so the
  // page would have nothing to show: the control's own notice explains that instead.
  const onRegenerated = useCallback(
    (step?: string) => {
      if (step !== "returned_to_review") router.refresh();
    },
    [router],
  );
  // The detail card is an h2, so the comparison is an h3.
  const regenerate = useRegenerateControl({
    question,
    onSettled: onRegenerated,
    compareHeadingLevel: 3,
  });
  return (
    <QuestionCard
      number={1}
      question={question}
      jobState="finished"
      heading={heading}
      readOnly
      editHref={`/question-bank/${question.questionId}/edit`}
      pictureActions={picture.actions}
      // A regeneration that fails its checks would leave an own question with nowhere to go.
      regenerate={question.own ? undefined : regenerate.toggle}
      footer={regenerate.panel}
      pictureStatus={picture.status}
    />
  );
}
