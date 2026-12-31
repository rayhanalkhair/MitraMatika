// The fields of a PG kompleks: each statement or option with its own key. The answer is worked out
// from the keys, never typed.
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import type { UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import { statementLabel, type ComplexVariant } from "@/lib/question-types";
import { EDIT_LIMITS, type EditFormValues } from "../../schema/edit-input";
import { AddRow, RemoveRow, type RowControls } from "./row-controls";

export function ComplexChoiceFields({
  register,
  variant,
  saved,
  errorText,
  countError,
  preview,
  controls,
}: {
  register: UseFormRegister<EditFormValues>;
  variant: ComplexVariant;
  saved: NonNullable<EditFormValues["statements"]>;
  errorText: (name: string, limit: number, required?: string) => string | undefined;
  // Too few right options on a multi_select.
  countError: string | undefined;
  preview: (index: number) => ReactNode;
  controls?: RowControls;
}) {
  const t = useTranslations("review.edit");
  const base = useId();
  const multi = variant === "multi_select";
  const errorId = `${base}-count`;
  return (
    <fieldset
      aria-describedby={countError ? errorId : undefined}
      className="flex min-w-0 flex-col gap-4"
    >
      <legend className="mb-1 font-heading text-sm font-semibold">
        {multi ? t("options") : t("statements")}
      </legend>
      {countError && (
        <p id={errorId} className="text-sm text-destructive">
          {countError}
        </p>
      )}
      {saved.map((statement, index) => {
        const id = `${base}-statement-${String(index)}`;
        const name = statementLabel(variant, index);
        const path = `statements.${String(index)}` as `statements.${number}`;
        return (
          <div key={index} className="flex min-w-0 flex-col gap-2">
            <Field
              id={id}
              label={
                multi
                  ? t("optionLabel", { label: name })
                  : t("statementLabel", { number: name })
              }
              error={errorText(
                `${path}.textMd`,
                EDIT_LIMITS.option,
                t("fieldRequiredStatement"),
              )}
            >
              {(a11y) => (
                <input
                  id={id}
                  type="text"
                  {...register(`${path}.textMd`)}
                  defaultValue={statement.textMd}
                  maxLength={EDIT_LIMITS.option}
                  {...a11y}
                  className={inputClass}
                />
              )}
            </Field>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                {...register(`${path}.correct`)}
                defaultChecked={statement.correct}
                aria-label={t(`keyStatement.${variant}`, { name })}
                aria-invalid={countError ? true : undefined}
                className="size-6 shrink-0 accent-primary"
              />
              {t(`keyShort.${variant}`)}
            </label>
            {preview(index)}
            {controls && (
              <RemoveRow
                controls={controls}
                index={index}
                label={
                  multi
                    ? t("removeOption", { label: name })
                    : t("removeStatement", { number: name })
                }
              />
            )}
          </div>
        );
      })}
      {controls && (
        <AddRow controls={controls} label={multi ? t("addOption") : t("addStatement")} />
      )}
    </fieldset>
  );
}
