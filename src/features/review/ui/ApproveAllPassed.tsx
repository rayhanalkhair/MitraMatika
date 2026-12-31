"use client";

import { useTranslations } from "next-intl";
import { CheckCheck } from "lucide-react";
import type { ReviewQuestion } from "../service/review";
import { useReviewToasts } from "./ReviewToasts";
import { displayStatus, isPassed, type JobState } from "./status-meta";
import { useBatchDecision } from "./use-question-decision";

// Long enough to read the line and reach "Batalkan"; the toast also stays while hovered or focused.
const UNDO_TIMEOUT_MS = 10_000;

/** The undecided questions whose checks passed: what "Setujui semua yang lolos" approves. */
export function passedUndecided(
  questions: ReviewQuestion[],
  jobState: JobState,
): ReviewQuestion[] {
  return questions.filter(
    (q) =>
      q.decision === "draft" &&
      !q.banked &&
      isPassed(displayStatus(q.verification, jobState)),
  );
}

/**
 * Approves every undecided question without an exception badge in one server call (design 2.2),
 * then offers "Batalkan" in a toast. Nothing when no such question is left.
 */
export function ApproveAllPassed({
  requestId,
  questions,
  jobState,
}: {
  requestId: string;
  questions: ReviewQuestion[];
  jobState: JobState;
}) {
  const t = useTranslations("review.approveAll");
  const toasts = useReviewToasts();
  const batch = useBatchDecision(requestId);
  const eligible = passedUndecided(questions, jobState);
  if (eligible.length === 0) return null;

  const undo = async (ids: string[]) => {
    const outcome = await batch.undo(ids);
    toasts.add(
      outcome.ok
        ? { title: t("undone") }
        : { title: t("undoError"), type: "error", priority: "high" },
    );
  };

  const approve = async () => {
    const outcome = await batch.run("approve", eligible);
    if (!outcome.ok) {
      toasts.add({ title: t("error"), type: "error", priority: "high" });
      return;
    }
    const { applied, refused } = outcome;
    toasts.add({
      title:
        refused.length > 0
          ? t("partial", { approved: applied.length, skipped: refused.length })
          : t("done", { count: applied.length }),
      timeout: UNDO_TIMEOUT_MS,
      ...(applied.length > 0
        ? {
            actionProps: {
              children: t("undo"),
              onClick: () => {
                void undo(applied);
              },
            },
          }
        : {}),
    });
  };

  return (
    <button
      type="button"
      disabled={batch.pending}
      onClick={() => {
        void approve();
      }}
      className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-input bg-card px-3 text-sm font-semibold text-foreground shadow-card transition-colors duration-150 hover:bg-secondary disabled:cursor-not-allowed disabled:text-muted-foreground"
    >
      <CheckCheck aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
      {/* The shorter phone label keeps the save buttons to one row at 390 px; the hidden word stays
          in the accessible name. */}
      <span>
        {t.rich("action", {
          count: eligible.length,
          wide: (chunks) => <span className="sr-only sm:not-sr-only">{chunks}</span>,
        })}
      </span>
    </button>
  );
}
