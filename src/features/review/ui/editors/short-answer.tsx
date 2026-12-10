// The fields only an isian singkat has: the other accepted forms and the unit. The answer itself
// is the form's "Jawaban akhir".
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import { SHORT_EDIT_LIMITS, type EditFormValues } from "../../schema/edit-input";

export function ShortAnswerFields({
  register,
  saved,
  errorText,
}: {
  register: UseFormRegister<EditFormValues>;
  saved: Pick<EditFormValues, "accepted" | "unit">;
  errorText: (name: string, limit: number) => string | undefined;
}) {
  const t = useTranslations("review.edit");
  const base = useId();
  const acceptedId = `${base}-accepted`;
  const unitId = `${base}-unit`;
  // Every form plus the separators.
  const acceptedLength = SHORT_EDIT_LIMITS.maxAccepted * (SHORT_EDIT_LIMITS.accepted + 2);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Field
        id={acceptedId}
        label={t("accepted")}
        hint={t("acceptedHint", { limit: SHORT_EDIT_LIMITS.maxAccepted })}
        error={errorText("accepted", acceptedLength)}
      >
        {(a11y) => (
          <input
            id={acceptedId}
            type="text"
            {...register("accepted")}
            defaultValue={saved.accepted}
            maxLength={acceptedLength}
            {...a11y}
            className={inputClass}
          />
        )}
      </Field>
      <Field
        id={unitId}
        label={t("unit")}
        hint={t("unitHint")}
        error={errorText("unit", SHORT_EDIT_LIMITS.unit)}
      >
        {(a11y) => (
          <input
            id={unitId}
            type="text"
            {...register("unit")}
            defaultValue={saved.unit}
            maxLength={SHORT_EDIT_LIMITS.unit}
            {...a11y}
            className={inputClass}
          />
        )}
      </Field>
    </div>
  );
}
