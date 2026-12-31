"use client";

// What the background check says about a question the teacher wrote. It reads the page again when
// the check's job ends, so the result appears by itself.
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { MathText } from "@/components/math/MathText";
import { useJobStatus } from "@/lib/jobs/client/use-job-status";
import { recheckOwnQuestionAction } from "../actions/recheck-own-question";
import type { OwnCheck as Check } from "../service/own-check";
import { BUTTON } from "./QuestionFields";

const ENDED = ["succeeded", "failed", "cancelled"];

export function OwnCheck({ questionId, check }: { questionId: string; check: Check }) {
  const t = useTranslations("review.own.check");
  const router = useRouter();
  const [capped, setCapped] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const { data } = useJobStatus(check.state === "checking" ? check.jobId : null);
  const ended = data?.kind === "ok" && ENDED.includes(data.job.status);
  useEffect(() => {
    if (ended) router.refresh();
  }, [ended, router]);

  if (check.state === "none") return null;
  const state = capped ? "cap" : check.state;
  const retry = state === "failed" || state === "cap" || state === "never";

  const again = () => {
    setFailed(false);
    start(async () => {
      try {
        const result = await recheckOwnQuestionAction({ questionId });
        if (!result.ok) setFailed(true);
        else if (result.queued === "cap") setCapped(true);
        else {
          setCapped(false);
          router.refresh();
        }
      } catch {
        setFailed(true);
      }
    });
  };

  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-lg border bg-card p-3 text-sm">
      <div role="status" className="flex min-w-0 flex-col gap-1">
        <p className="flex items-center gap-2 font-semibold">
          {state === "checking" && (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 shrink-0 motion-safe:animate-spin"
            />
          )}
          {t(state)}
        </p>
        {check.state === "disagreed" && check.sentence && (
          <p className="min-w-0 break-words">
            <MathText text={check.sentence} />
          </p>
        )}
      </div>
      {retry && (
        <button
          type="button"
          disabled={pending}
          onClick={again}
          className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
        >
          {t("again")}
        </button>
      )}
      {failed && (
        <p role="alert" className="font-medium text-destructive">
          {t("error")}
        </p>
      )}
      <p className="text-muted-foreground">{t("byAi")}</p>
    </div>
  );
}
