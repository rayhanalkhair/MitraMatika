"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { StimulusBody } from "@/components/stimulus/StimulusBox";
import { inputClass } from "@/components/forms/field-styles";
import { STIMULUS_BODY_MAX } from "@/features/question-types/stimulus";
import { editStimulusAction } from "../actions/edit-stimulus";
import type { ReviewStimulus } from "../service/review";
import {
  figureChange,
  FigureFields,
  figureForm,
  type FigureForm,
} from "./editors/figure";

const BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

const seenKey = (id: string) => `mitramatika.review.stimulus.seen.${id}`;

function seenBefore(id: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(id)) === "1";
  } catch {
    return false;
  }
}

interface StimulusForm {
  bodyMd: string;
  figure?: FigureForm;
}

function StimulusEditor({
  stimulus,
  members,
  onClose,
  onSaved,
}: {
  stimulus: ReviewStimulus;
  members: { questionId: string; rowVersion: number }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("review.stimulus");
  const fieldId = useId();
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { register, control, handleSubmit } = useForm<StimulusForm>({
    defaultValues: {
      bodyMd: stimulus.bodyMd,
      ...(stimulus.figure ? { figure: figureForm(stimulus.figure) } : {}),
    },
  });
  const figure = useWatch({ control, name: "figure" });

  const save = handleSubmit(async (values) => {
    setFailure(null);
    const change =
      stimulus.figure && values.figure
        ? figureChange(stimulus.figure, values.figure)
        : { figure: undefined };
    if ("invalid" in change || values.bodyMd.trim() === "") {
      setFailure(t("errors.invalid"));
      return;
    }
    setSaving(true);
    try {
      const result = await editStimulusAction({
        stimulusId: stimulus.id,
        members,
        bodyMd: values.bodyMd,
        ...(change.figure === undefined ? {} : { figure: change.figure }),
      });
      if (result.ok) {
        onSaved();
        onClose();
        return;
      }
      setFailure(t(`errors.${result.reason === "not_found" ? "stale" : result.reason}`));
    } catch {
      setFailure(t("errors.generic"));
    } finally {
      setSaving(false);
    }
  });

  return (
    <form
      onSubmit={(event) => void save(event)}
      noValidate
      className="flex min-w-0 flex-col gap-3"
    >
      <p className="text-sm text-muted-foreground">{t("editHint")}</p>
      <label htmlFor={fieldId} className="text-sm font-medium">
        {t("textLabel")}
      </label>
      <textarea
        id={fieldId}
        rows={6}
        maxLength={STIMULUS_BODY_MAX}
        {...register("bodyMd")}
        className={inputClass}
      />
      {stimulus.figure && figure && (
        <FigureFields
          saved={stimulus.figure}
          value={figure}
          register={register}
          refused={false}
          idPrefix={fieldId}
        />
      )}
      {failure && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving}
          className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
        >
          {saving ? t("saving") : t("save")}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
        >
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}

/**
 * The questions of one stimulus set under their stimulus (design 2.2). The stimulus is open the
 * first time the teacher meets it and folded after that; the choice is kept in this browser only.
 */
export function StimulusGroup({
  stimulus,
  from,
  to,
  members,
  editable,
  onSaved,
  children,
}: {
  stimulus: ReviewStimulus;
  // The numbers of the set's first and last question.
  from: number;
  to: number;
  // Every question of the set, not only those a filter shows.
  members: { questionId: string; rowVersion: number }[];
  editable: boolean;
  onSaved: () => void;
  children: ReactNode;
}) {
  const t = useTranslations("review.stimulus");
  const headingId = useId();
  // Only rendered once the list has loaded on the client, so reading storage here is safe.
  const [open, setOpen] = useState(() => !seenBefore(stimulus.id));
  const [editing, setEditing] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // The form takes the focus with it when it closes: hand it back to what opened it.
  useEffect(() => {
    if (editing) wasEditing.current = true;
    else if (wasEditing.current) editRef.current?.focus();
  }, [editing]);
  useEffect(() => {
    try {
      window.localStorage.setItem(seenKey(stimulus.id), "1");
    } catch {
      // Private mode or storage off: open again next visit.
    }
  }, [stimulus.id]);

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-primary/30 bg-accent/30 p-2 sm:p-3"
    >
      <details
        open={open}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
        }}
        className="min-w-0 rounded-lg border bg-card px-3 sm:px-4"
      >
        <summary className="flex min-h-11 cursor-pointer items-center">
          <h3 id={headingId} className="font-heading text-base font-bold">
            {from === to
              ? t("headingOne", { number: String(from) })
              : t("heading", { from: String(from), to: String(to) })}
          </h3>
        </summary>
        <div className="flex min-w-0 flex-col gap-3 pb-3">
          {editing ? (
            <StimulusEditor
              stimulus={stimulus}
              members={members}
              onClose={() => {
                setEditing(false);
              }}
              onSaved={onSaved}
            />
          ) : (
            <>
              <StimulusBody bodyMd={stimulus.bodyMd} figure={stimulus.figure} />
              {editable && (
                <button
                  ref={editRef}
                  type="button"
                  onClick={() => {
                    setEditing(true);
                  }}
                  className={`${BUTTON} self-start px-2 text-primary hover:underline`}
                >
                  <Pencil aria-hidden="true" className="size-4" />
                  {t("edit")}
                </button>
              )}
            </>
          )}
        </div>
      </details>
      <ol className="flex min-w-0 flex-col gap-3">{children}</ol>
    </div>
  );
}
