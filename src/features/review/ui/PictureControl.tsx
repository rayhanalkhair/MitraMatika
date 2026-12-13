// A client hook through its importer (ReviewList, a "use client" module).
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { isTerminal } from "@/lib/jobs/client/status";
import { useJobStatus } from "@/lib/jobs/client/use-job-status";
import { addPictureAction, removePictureAction } from "../actions/picture";
import type { ReviewQuestion } from "../service/review";
import type { PictureAction } from "./CardMenu";

// How the job ended, from its last step.
const STEPS = ["unavailable", "limit", "storage", "failed", "skipped"] as const;

/**
 * A card's decorative picture: the menu actions that can be taken now, and one polite line saying
 * what is happening. A job asked for with the whole request is followed quietly; only one the
 * teacher started here reports how it ended.
 */
export function usePictureControl({
  question,
  enabled,
  onSettled,
}: {
  question: ReviewQuestion;
  /** Actions are offered once the request has finished. */
  enabled: boolean;
  onSettled: () => void;
}): { actions: PictureAction[]; status: ReactNode } {
  const t = useTranslations("review.picture");
  const [started, setStarted] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [sending, startSending] = useTransition();
  const [removing, startRemoving] = useTransition();
  // Whether the teacher approved the question after asking: the new picture reopens it.
  const [wasApproved, setWasApproved] = useState(false);

  const jobId = started ?? question.pictureOptions?.pendingJobId ?? null;
  const status = useJobStatus(jobId);
  const job =
    jobId !== null && status.data?.kind === "ok" && status.data.job.id === jobId
      ? status.data.job
      : null;
  const finished = job !== null && isTerminal(job.status);
  const step = typeof job?.progress?.step === "string" ? job.progress.step : undefined;

  // Read the question again, once per finished job.
  const settled = useRef<string | null>(null);
  useEffect(() => {
    if (job && finished && settled.current !== job.id) {
      settled.current = job.id;
      onSettled();
    }
  }, [job, finished, onSettled]);

  const drawing = sending || (jobId !== null && !finished);
  if (drawing && question.decision === "approved" && !wasApproved) setWasApproved(true);
  let ended: string | null = null;
  if (finished && job.id === started) {
    const refused = STEPS.find((value) => value === step);
    ended =
      step === "saved"
        ? t(wasApproved && question.decision === "draft" ? "addedReapprove" : "added")
        : t(`errors.${job.status === "succeeded" ? (refused ?? "failed") : "failed"}`);
  }

  function add() {
    startSending(async () => {
      setMessage(null);
      setWasApproved(false);
      const result = await addPictureAction({ questionId: question.questionId });
      if (result.ok) {
        setStarted(result.jobId);
        return;
      }
      const { reason } = result;
      setMessage(
        reason === "signed_out"
          ? t("errors.signedOut")
          : reason === "unavailable" ||
              reason === "limit" ||
              reason === "notReady" ||
              reason === "noScene"
            ? t(`errors.${reason}`)
            : t("errors.generic"),
      );
    });
  }

  function remove() {
    startRemoving(async () => {
      setMessage(null);
      const result = await removePictureAction({
        questionId: question.questionId,
        expectedRowVersion: question.rowVersion,
      });
      if (result.ok) {
        setStarted(null);
        setMessage(t("removed"));
        onSettled();
        return;
      }
      const { reason } = result;
      setMessage(
        reason === "signed_out"
          ? t("errors.signedOut")
          : reason === "stale" || reason === "notReady"
            ? t(`errors.${reason}`)
            : t("errors.generic"),
      );
    });
  }

  const actions: PictureAction[] = [];
  if (enabled && !drawing && !removing) {
    if (question.pictureOptions?.canDraw) {
      const id = question.illustration ? "replace" : "add";
      actions.push({ id, label: t(`menu.${id}`), onSelect: add });
    }
    if (question.illustration) {
      actions.push({ id: "remove", label: t("menu.remove"), onSelect: remove });
    }
  }

  const text = drawing ? t("drawing") : (message ?? ended);
  // Where no picture can be shown or asked for, there is nothing to announce.
  const relevant =
    question.pictureOptions !== undefined || question.illustration !== undefined;
  return {
    actions,
    // One persistent region, so each change is announced from the same node.
    status:
      relevant || text ? (
        <p role="status" className={text ? "text-sm text-muted-foreground" : "sr-only"}>
          {text}
        </p>
      ) : null,
  };
}
