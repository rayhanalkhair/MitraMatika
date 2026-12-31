// What the checks found in a question the teacher wrote: fix it, or save it anyway with a note.
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Field } from "@/components/forms/Field";
import { textAreaClass } from "@/components/forms/field-styles";
import { MathText } from "@/components/math/MathText";
import { BUTTON } from "./QuestionFields";

export function FindingsBox({
  findings,
  note,
  noteRefused,
  pending,
  onNote,
  onSave,
}: {
  findings: string[];
  note: string;
  noteRefused: boolean;
  pending: boolean;
  onNote: (note: string) => void;
  onSave: () => void;
}) {
  const t = useTranslations("review.own");
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-destructive bg-card p-4">
      <div role="alert" className="flex min-w-0 flex-col gap-2 text-sm">
        <p className="font-semibold text-destructive">{t("findingsTitle")}</p>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {findings.map((finding) => (
            <li key={finding} className="min-w-0 break-words">
              <MathText text={finding} />
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground">{t("findingsHint")}</p>
      </div>
      <Field
        id={id}
        label={t("note")}
        hint={t("noteHint")}
        error={noteRefused ? t("noteInvalid") : undefined}
      >
        {(a11y) => (
          <textarea
            id={id}
            name="note"
            rows={2}
            maxLength={500}
            value={note}
            onChange={(event) => {
              onNote(event.target.value);
            }}
            {...a11y}
            className={`${textAreaClass} h-20`}
          />
        )}
      </Field>
      <button
        type="button"
        disabled={pending}
        onClick={onSave}
        className={`${BUTTON} self-start border border-input bg-card text-foreground hover:bg-secondary`}
      >
        {t("saveWithNote")}
      </button>
    </div>
  );
}
