// The fields of an uraian: the model answer and the key points, one per line.
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import type { UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { textAreaClass } from "@/components/forms/field-styles";
import { ESSAY_LIMITS } from "@/lib/question-types";
import type { EditFormValues } from "../../schema/edit-input";

// Every point at its limit, plus the line breaks and a few blank lines.
const POINTS_LENGTH = ESSAY_LIMITS.maxKeyPoints * (ESSAY_LIMITS.keyPoint + 4);

export function EssayFields({
  register,
  saved,
  errorText,
  answerPreview,
  children,
}: {
  register: UseFormRegister<EditFormValues>;
  saved: Pick<EditFormValues, "answerDisplayMd" | "keyPoints">;
  errorText: (name: string, limit: number, required?: string) => string | undefined;
  answerPreview: ReactNode;
  /** What follows the model answer: its unit and answer rule. */
  children: ReactNode;
}) {
  const t = useTranslations("review.edit");
  const base = useId();
  const answerId = `${base}-answer`;
  const pointsId = `${base}-points`;
  const bounds = {
    min: ESSAY_LIMITS.minKeyPoints,
    max: ESSAY_LIMITS.maxKeyPoints,
  };
  // A count or a length gets the rule; math that does not parse keeps its own message.
  const pointsError = errorText("keyPoints", POINTS_LENGTH);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <Field
          id={answerId}
          label={t("modelAnswer")}
          error={errorText(
            "answerDisplayMd",
            ESSAY_LIMITS.answer,
            t("fieldRequiredAnswer"),
          )}
        >
          {(a11y) => (
            <textarea
              id={answerId}
              {...register("answerDisplayMd")}
              defaultValue={saved.answerDisplayMd}
              rows={5}
              maxLength={ESSAY_LIMITS.answer}
              {...a11y}
              className={`${textAreaClass} h-36`}
            />
          )}
        </Field>
        {answerPreview}
      </div>
      {children}
      <Field
        id={pointsId}
        label={t("keyPoints")}
        hint={t("keyPointsHint", bounds)}
        error={
          pointsError && pointsError !== t("fieldMath")
            ? t("fieldKeyPoints", { ...bounds, limit: ESSAY_LIMITS.keyPoint })
            : pointsError
        }
      >
        {(a11y) => (
          <textarea
            id={pointsId}
            {...register("keyPoints")}
            defaultValue={saved.keyPoints}
            rows={5}
            maxLength={POINTS_LENGTH}
            {...a11y}
            className={`${textAreaClass} h-36`}
          />
        )}
      </Field>
    </div>
  );
}
