"use client";

import { useTranslations } from "next-intl";
import { Archive, Check, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DecisionAction } from "@/features/review/service/decision";
import type { ReviewQuestion } from "@/features/review/service/review";
import { OverrideDialog } from "./OverrideDialog";
import { awaitsRegeneration, type DisplayStatus, type JobState } from "./status-meta";

const baseButtonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";
// Setujui is the one filled action; Tolak, undo and the disabled wait button are outlined.
const approveClass = `${baseButtonClass} bg-success text-primary-foreground hover:bg-success/90`;
const buttonClass = `${baseButtonClass} border border-input bg-card text-foreground hover:bg-secondary`;

// Focus fell to the page because Batalkan, which held it, was removed.
function focusLost(undoHadFocus: { current: boolean }): boolean {
  const active = document.activeElement;
  return undoHadFocus.current && (active === null || active === document.body);
}

export function DecisionBar({
  question,
  displayStatus,
  jobState,
  onDecide,
  error,
  pending,
  regenerate,
  menu,
  compact = false,
}: {
  question: ReviewQuestion;
  displayStatus: DisplayStatus;
  jobState: JobState;
  onDecide: (action: DecisionAction, overrideNote?: string) => void;
  error: string | null;
  pending: boolean;
  // "Buat ulang", between Setujui and Tolak (design 2.2: one row of actions).
  regenerate?: ReactNode;
  // The card's "..." menu, at the end of the row.
  menu?: ReactNode;
  // The decided card's one line: the decision and its undo, no border and no menu.
  compact?: boolean;
}) {
  const t = useTranslations("review");
  const [dialogOpen, setDialogOpen] = useState(false);
  const contradiction = question.verification.status === "ketidaksesuaian";
  const checksRunning =
    displayStatus === "checking" ||
    displayStatus === "waiting" ||
    awaitsRegeneration(question.verification, jobState);

  // The decision swaps the buttons, so focus would be lost: after a decision it moves to the
  // control that comes next (undo after approve or reject, Setujui after undo).
  const approveRef = useRef<HTMLButtonElement>(null);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);
  const focusNext = useRef<"undo" | "approve" | null>(null);
  // Whether Batalkan held focus when it left: set on focus, cleared only when focus moves to
  // another element (removing a focused element blurs with no related target).
  const undoHadFocus = useRef(false);
  useEffect(() => {
    const next = focusNext.current;
    if (next === "undo" && question.decision !== "draft") {
      focusNext.current = null;
      undoRef.current?.focus();
    } else if (
      question.decision === "draft" &&
      (next === "approve" || focusLost(undoHadFocus))
    ) {
      // After undo, or after a refused decision rolled back with focus on the removed Batalkan
      // (the rollback can render after the error, so this cannot wait on the error).
      focusNext.current = null;
      (approveRef.current ?? rejectRef.current)?.focus();
    }
    if (question.decision === "draft") undoHadFocus.current = false;
  }, [question.decision]);
  // A refusal arms nothing: a later change from elsewhere (a batch, a poll) must not pull focus.
  useEffect(() => {
    if (error) focusNext.current = null;
  }, [error]);

  const decide = (action: DecisionAction, overrideNote?: string) => {
    focusNext.current = action === "reset" ? "approve" : "undo";
    if (overrideNote === undefined) onDecide(action);
    else onDecide(action, overrideNote);
  };

  if (question.banked) {
    return (
      <div className="flex min-w-0 items-center justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 self-start rounded-full bg-accent px-3 py-1.5 text-sm font-medium text-accent-foreground">
          <Archive aria-hidden="true" className="size-4 shrink-0" />
          {t("bank.savedLabel")}
        </p>
        {/* Also on the collapsed card: a saved question can still gain or lose its picture. */}
        {menu}
      </div>
    );
  }

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${compact ? "" : "border-t pt-3"}`}>
      {question.decision === "draft" ? (
        <div data-slot="question-actions" className="flex flex-wrap items-center gap-2">
          {checksRunning ? (
            <button type="button" disabled className={buttonClass}>
              {t("decision.waitingChecks")}
            </button>
          ) : (
            <button
              ref={approveRef}
              type="button"
              disabled={pending}
              onClick={() => {
                if (contradiction) setDialogOpen(true);
                else decide("approve");
              }}
              className={approveClass}
            >
              <Check aria-hidden="true" className="size-4 shrink-0" />
              {contradiction ? t("decision.approveWithNote") : t("decision.approve")}
            </button>
          )}
          {regenerate}
          <button
            ref={rejectRef}
            type="button"
            disabled={pending}
            onClick={() => {
              decide("reject");
            }}
            className={buttonClass}
          >
            <X aria-hidden="true" className="size-4 shrink-0" />
            {t("decision.reject")}
          </button>
          {menu && <div className="ml-auto">{menu}</div>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <p
            role="status"
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold ${
              question.decision === "approved"
                ? "bg-success-soft text-success-foreground"
                : "bg-destructive-soft text-destructive-foreground"
            }`}
          >
            {question.decision === "approved" ? (
              <>
                <Check aria-hidden="true" className="size-4 shrink-0" />
                {question.override
                  ? t("decision.approvedWithNote")
                  : t("decision.approved")}
              </>
            ) : (
              <>
                <X aria-hidden="true" className="size-4 shrink-0" />
                {t("decision.rejected")}
              </>
            )}
          </p>
          <button
            ref={undoRef}
            type="button"
            disabled={pending}
            onFocus={() => {
              undoHadFocus.current = true;
            }}
            onBlur={(event) => {
              if (event.relatedTarget !== null) undoHadFocus.current = false;
            }}
            onClick={() => {
              decide("reset");
            }}
            // "Batalkan" on screen; the name says what it undoes (the visible word starts it).
            aria-label={t("decision.undo")}
            className={buttonClass}
          >
            <Undo2 aria-hidden="true" className="size-4 shrink-0" />
            {t("decision.undoShort")}
          </button>
          {menu && !compact && <div className="ml-auto">{menu}</div>}
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {contradiction && (
        <OverrideDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onConfirm={(note) => {
            decide("approve", note);
          }}
        />
      )}
    </div>
  );
}
