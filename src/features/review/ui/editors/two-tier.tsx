// The reason tier of a two-tier question: four reasons and the key among them. The answer tier
// uses the option fields of a pilihan ganda.
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import type { UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import { EDIT_LIMITS, type EditFormValues } from "../../schema/edit-input";

export function TwoTierReasonFields({
  register,
  saved,
  errorText,
  keyError,
  preview,
}: {
  register: UseFormRegister<EditFormValues>;
  saved: Pick<EditFormValues, "reasonOptions" | "reasonLabel">;
  errorText: (name: string, limit: number, required?: string) => string | undefined;
  preview: (index: number) => ReactNode;
  // No reason marked yet.
  keyError?: string;
}) {
  const t = useTranslations("review.edit");
  const base = useId();
  return (
    <fieldset
      aria-describedby={keyError ? `${base}-key` : undefined}
      data-invalid={keyError ? "true" : undefined}
      className="flex min-w-0 flex-col gap-4"
    >
      <legend className="mb-1 font-heading text-sm font-semibold">{t("reasons")}</legend>
      {keyError && (
        <p id={`${base}-key`} className="text-sm text-destructive">
          {keyError}
        </p>
      )}
      {saved.reasonOptions?.map((option, index) => {
        const id = `${base}-reason-${option.label}`;
        const path =
          `reasonOptions.${String(index)}.textMd` as `reasonOptions.${number}.textMd`;
        return (
          <div key={option.label} className="flex min-w-0 items-start gap-3">
            <input
              type="radio"
              {...register("reasonLabel")}
              value={option.label}
              defaultChecked={saved.reasonLabel === option.label}
              aria-label={t("keyReason", { label: option.label })}
              className="mt-3 size-6 shrink-0 accent-primary"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Field
                id={id}
                label={t("reasonLabel", { label: option.label })}
                error={errorText(
                  path,
                  EDIT_LIMITS.option,
                  t("fieldRequiredReason", { label: option.label }),
                )}
              >
                {(a11y) => (
                  <input
                    id={id}
                    type="text"
                    {...register(path)}
                    defaultValue={option.textMd}
                    maxLength={EDIT_LIMITS.option}
                    {...a11y}
                    className={inputClass}
                  />
                )}
              </Field>
              {preview(index)}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
