// The unit of a written answer, for an isian singkat and an uraian.
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import { SHORT_EDIT_LIMITS, type EditFormValues } from "../../schema/edit-input";

export function UnitField({
  register,
  saved,
  errorText,
}: {
  register: UseFormRegister<EditFormValues>;
  saved: string | undefined;
  errorText: (name: string, limit: number) => string | undefined;
}) {
  const t = useTranslations("review.edit");
  const id = useId();
  return (
    <Field
      id={id}
      label={t("unit")}
      hint={t("unitHint")}
      error={errorText("unit", SHORT_EDIT_LIMITS.unit)}
    >
      {(a11y) => (
        <input
          id={id}
          type="text"
          {...register("unit")}
          defaultValue={saved}
          maxLength={SHORT_EDIT_LIMITS.unit}
          {...a11y}
          className={inputClass}
        />
      )}
    </Field>
  );
}
