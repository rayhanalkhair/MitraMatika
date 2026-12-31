"use client";

// What the background check says about a question the teacher wrote. It reads the page again when
// the check's job ends, so the result appears by itself.
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { textAreaClass } from "@/components/forms/field-styles";
import { MathText } from "@/components/math/MathText";
import { Modal } from "@/components/ui/modal";
import { useJobStatus } from "@/lib/jobs/client/use-job-status";
import { cn } from "@/lib/utils";
import { confirmOwnKeyAction } from "../actions/confirm-own-key";
import { recheckOwnQuestionAction } from "../actions/recheck-own-question";
import type { OwnCheck as Check } from "../service/own-check";
import { BUTTON } from "./QuestionFields";

const ENDED = ["succeeded", "failed", "cancelled"];

// The server's bounds (features/review/service/decision.ts), which it checks again.
const NOTE_MIN = 10;
const NOTE_MAX = 500;

const PRIMARY = `${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`;
const SECONDARY = `${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`;

type Refusal = "noteInvalid" | "conflict" | "error";

/** "Kunci saya benar": the teacher says why the key stays although the check contradicts it. */
function KeepKey(question: {
  questionId: string;
  versionId: string;
  rowVersion: number;
}) {
  const t = useTranslations("review.own.check");
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [pending, start] = useTransition();

  const change = (next: boolean) => {
    setOpen(next);
    if (!next) {
      setNote("");
      setRefusal(null);
    }
  };

  const save = () => {
    const length = note.trim().length;
    if (length < NOTE_MIN || length > NOTE_MAX) {
      setRefusal("noteInvalid");
      return;
    }
    setRefusal(null);
    start(async () => {
      try {
        const result = await confirmOwnKeyAction({ ...question, note });
        if (result.ok) {
          change(false);
          router.refresh();
        } else {
          setRefusal(result.reason === "conflict" ? "conflict" : "error");
        }
      } catch {
        setRefusal("error");
      }
    });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
        }}
        className={PRIMARY}
      >
        {t("keep")}
      </button>
      <Modal
        open={open}
        onOpenChange={change}
        title={t("keep")}
        confirmClose={note.trim() !== ""}
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                change(false);
              }}
              className={SECONDARY}
            >
              {t("cancel")}
            </button>
            <button type="button" disabled={pending} onClick={save} className={PRIMARY}>
              {t("keepSave")}
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-sm">
          <label htmlFor={id} className="font-medium">
            {t("note")}
          </label>
          <textarea
            id={id}
            value={note}
            rows={4}
            maxLength={NOTE_MAX}
            aria-describedby={`${id}-hint`}
            aria-invalid={refusal === "noteInvalid" || undefined}
            onChange={(event) => {
              setNote(event.target.value);
              setRefusal(null);
            }}
            className={cn(textAreaClass, "h-32")}
          />
          <p id={`${id}-hint`} className="text-muted-foreground">
            {t("noteHint")}
          </p>
          {refusal && (
            <p role="alert" className="font-medium text-destructive">
              {t(refusal)}
            </p>
          )}
        </div>
      </Modal>
    </>
  );
}

export function OwnCheck({
  questionId,
  versionId,
  rowVersion,
  check,
}: {
  questionId: string;
  versionId: string;
  rowVersion: number;
  check: Check;
}) {
  const t = useTranslations("review.own.check");
  const router = useRouter();
  // Why the last "Periksa lagi" was not taken up.
  const [refused, setRefused] = useState<"cap" | "budget" | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const { data } = useJobStatus(check.state === "checking" ? check.jobId : null);
  const ended = data?.kind === "ok" && ENDED.includes(data.job.status);
  useEffect(() => {
    if (ended) router.refresh();
  }, [ended, router]);

  if (check.state === "none") return null;
  const state = refused ?? check.state;
  const retry =
    state === "failed" || state === "cap" || state === "budget" || state === "never";
  const contradicted = state === "disagreed" || state === "mismatch";
  const sentence =
    check.state === "disagreed" || check.state === "confirmed" ? check.sentence : null;
  const faults =
    check.state === "mismatch" || check.state === "confirmed" ? (check.faults ?? []) : [];
  const byAi = !(state === "mismatch" || (check.state === "confirmed" && !check.ai));

  const again = () => {
    setFailed(false);
    start(async () => {
      try {
        const result = await recheckOwnQuestionAction({ questionId });
        if (!result.ok) setFailed(true);
        else if (result.queued === "cap" || result.queued === "budget") {
          setRefused(result.queued);
        } else {
          setRefused(null);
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
        {faults.map((fault) => (
          <p key={fault} className="min-w-0 break-words">
            <MathText text={fault} />
          </p>
        ))}
        {sentence && (
          <p className="min-w-0 break-words">
            <MathText text={sentence} />
          </p>
        )}
      </div>
      {check.state === "confirmed" && (
        <p className="min-w-0 break-words whitespace-pre-line">{check.note}</p>
      )}
      {(contradicted || check.state === "confirmed") && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {contradicted && (
            <KeepKey
              questionId={questionId}
              versionId={versionId}
              rowVersion={rowVersion}
            />
          )}
          <Link
            href={`/question-bank/${questionId}/edit`}
            className="inline-flex min-h-11 items-center rounded-lg font-semibold text-primary hover:underline"
          >
            {t("edit")}
          </Link>
        </div>
      )}
      {retry && (
        <button type="button" disabled={pending} onClick={again} className={SECONDARY}>
          {t("again")}
        </button>
      )}
      {failed && (
        <p role="alert" className="font-medium text-destructive">
          {t("error")}
        </p>
      )}
      {byAi && <p className="text-muted-foreground">{t("byAi")}</p>}
    </div>
  );
}
