// The fields of a menjodohkan: each premise with the letter it is paired with, then the responses.
// The answer follows from the pairs.
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";
import { Controller, type Control, type UseFormRegister } from "react-hook-form";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import { Select } from "@/components/ui/select";
import { responseLabel } from "@/lib/question-types";
import {
  EDIT_LIMITS,
  type EditFormValues,
  type EditInput,
} from "../../schema/edit-input";
import { AddRow, RemoveRow, type RowControls } from "./row-controls";

// A dropdown option is plain text: the common LaTeX of an SMP answer is written out.
const plainOption = (text: string) =>
  text
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\(?:text|mathrm|textrm)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\times/g, "×")
    .replace(/\{,\}/g, ",")
    .replace(/\$/g, "");

export function MatchingFields({
  register,
  control,
  saved,
  errorText,
  pairError,
  preview,
  texts,
  controls,
}: {
  register: UseFormRegister<EditFormValues>;
  control: Control<EditFormValues, unknown, EditInput>;
  saved: EditFormValues;
  errorText: (name: string, limit: number, required?: string) => string | undefined;
  // Two premises share a response.
  pairError: string | undefined;
  preview: (list: "premises" | "responses", index: number) => ReactNode;
  // The responses as typed now, for the picker.
  texts: { textMd?: string }[];
  // A pair is added and removed as one: a statement with a response.
  controls?: RowControls;
}) {
  const t = useTranslations("review.edit");
  const base = useId();
  const errorId = `${base}-pairs`;
  const responses = saved.responses ?? [];
  return (
    <>
      <fieldset
        aria-describedby={pairError ? errorId : undefined}
        className="flex min-w-0 flex-col gap-4"
      >
        <legend className="mb-1 font-heading text-sm font-semibold">
          {t("statements")}
        </legend>
        {pairError && (
          <p id={errorId} className="text-sm text-destructive">
            {pairError}
          </p>
        )}
        {(saved.premises ?? []).map((premise, index) => {
          const id = `${base}-premise-${String(index)}`;
          const number = String(index + 1);
          const path = `premises.${String(index)}` as `premises.${number}`;
          return (
            <div key={index} className="flex min-w-0 flex-col gap-2">
              <Field
                id={id}
                label={t("statementLabel", { number })}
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
                    defaultValue={premise.textMd}
                    maxLength={EDIT_LIMITS.option}
                    {...a11y}
                    className={inputClass}
                  />
                )}
              </Field>
              {preview("premises", index)}
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`${id}-pair`} className="text-sm font-medium">
                  {t("pairLabel", { number })}
                </label>
                <Controller
                  control={control}
                  name={`${path}.response`}
                  render={({ field }) => (
                    <Select
                      id={`${id}-pair`}
                      name={field.name}
                      value={field.value}
                      onValueChange={field.onChange}
                      onBlur={field.onBlur}
                      aria-invalid={pairError ? true : undefined}
                      aria-describedby={pairError ? errorId : undefined}
                      options={responses.map((_, option) => ({
                        value: responseLabel(option),
                        label: `${responseLabel(option)}. ${plainOption(texts[option]?.textMd ?? "")}`,
                      }))}
                    />
                  )}
                />
              </div>
              {controls && (
                <RemoveRow
                  controls={controls}
                  index={index}
                  label={t("removeStatement", { number })}
                />
              )}
            </div>
          );
        })}
        {controls && <AddRow controls={controls} label={t("addStatement")} />}
      </fieldset>
      <fieldset className="flex min-w-0 flex-col gap-4">
        <legend className="mb-1 font-heading text-sm font-semibold">
          {t("options")}
        </legend>
        {responses.map((response, index) => {
          const id = `${base}-response-${String(index)}`;
          const label = responseLabel(index);
          const path = `responses.${String(index)}` as `responses.${number}`;
          return (
            <div key={index} className="flex min-w-0 flex-col gap-2">
              <Field
                id={id}
                label={t("optionLabel", { label })}
                error={errorText(
                  `${path}.textMd`,
                  EDIT_LIMITS.option,
                  t("fieldRequiredOption", { label }),
                )}
              >
                {(a11y) => (
                  <input
                    id={id}
                    type="text"
                    {...register(`${path}.textMd`)}
                    defaultValue={response.textMd}
                    maxLength={EDIT_LIMITS.option}
                    {...a11y}
                    className={inputClass}
                  />
                )}
              </Field>
              {preview("responses", index)}
            </div>
          );
        })}
      </fieldset>
    </>
  );
}
