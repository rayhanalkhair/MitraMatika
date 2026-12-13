"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { usePictureControl } from "@/features/review/ui/PictureControl";
import { QuestionCard } from "@/features/review/ui/QuestionCard";
import type { ReviewQuestion } from "@/features/review";
import { BankRegenerate } from "./BankRegenerate";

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
  // The bank offers no drawing (no pictureOptions), only removing the picture there is.
  const picture = usePictureControl({ question, enabled: true, onSettled });
  return (
    <QuestionCard
      number={1}
      question={question}
      jobState="finished"
      heading={heading}
      readOnly
      editHref={`/question-bank/${question.questionId}/edit`}
      pictureActions={picture.actions}
      footer={
        <>
          <BankRegenerate question={question} />
          {picture.status}
        </>
      }
    />
  );
}
