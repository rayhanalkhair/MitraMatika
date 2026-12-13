"use client";

import { useTranslations } from "next-intl";
import type { UseFormRegisterReturn } from "react-hook-form";
import { FigureView } from "@/components/figure/FigureView";
import { Field } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import {
  applyFigureValues,
  figureFields,
  figureValues,
  type FieldLabel,
} from "@/features/figures/fields";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import type { EditFormValues } from "../../schema/edit-input";

export type FigureForm = NonNullable<EditFormValues["figure"]>;

/** `register` of any form that holds a figure under `figure`. */
type RegisterFigure = (
  name: "figure.removed" | `figure.values.${number}`,
) => UseFormRegisterReturn;

/** The form's starting values for a figure. */
export function figureForm(figure: FigureSpec): FigureForm {
  const values = figureValues(figure);
  return {
    values: figureFields(figure).map((field, i) =>
      field.kind === "check" ? values[i] === "1" : values[i],
    ),
    removed: false,
  };
}

const asText = (values: FigureForm["values"]) =>
  values.map((value) => (typeof value === "string" ? value : value ? "1" : ""));

/**
 * What a save sends for the figure: null removes it, undefined keeps it, else the new spec.
 * `invalid` when the values do not make a figure.
 */
export function figureChange(
  saved: FigureSpec,
  form: FigureForm,
): { figure: unknown } | { invalid: true } {
  if (form.removed) return { figure: null };
  const values = asText(form.values);
  const before = figureValues(saved);
  if (values.every((value, i) => value.trim() === before[i].trim())) {
    return { figure: undefined };
  }
  const next = applyFigureValues(saved, values);
  return parseFigure(next).ok ? { figure: next } : { invalid: true };
}

// What a figure's text may hold (spec.ts): a label is short, a table cell longer.
const MAX_LENGTH: Partial<Record<FieldLabel, number>> = {
  header: 80,
  cell: 80,
  unit: 8,
};
const LABEL_LENGTH = 24;

/** The changed values that make no figure on their own; all the changed ones when none does. */
function refusedFields(saved: FigureSpec, values: readonly string[]): Set<number> {
  const before = figureValues(saved);
  const changed = before.flatMap((value, i) => (values[i] === value ? [] : [i]));
  const alone = changed.filter((i) => {
    const only = before.map((value, at) => (at === i ? values[i] : value));
    return !parseFigure(applyFigureValues(saved, only)).ok;
  });
  return new Set(alone.length > 0 ? alone : changed);
}

export function FigureFields({
  saved,
  value,
  register,
  refused,
  idPrefix,
}: {
  saved: FigureSpec;
  value: FigureForm;
  register: RegisterFigure;
  /** A save was refused because of these values. */
  refused: boolean;
  idPrefix: string;
}) {
  const t = useTranslations("review.edit.figure");
  const parsed = parseFigure(applyFigureValues(saved, asText(value.values)));
  const marked = refused ? refusedFields(saved, asText(value.values)) : new Set<number>();
  return (
    <fieldset className="flex min-w-0 flex-col gap-4">
      <legend className="mb-1 font-heading text-sm font-semibold">{t("heading")}</legend>
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      {value.removed ? (
        <p role="status" className="text-sm">
          {t("removed")}
        </p>
      ) : (
        <div className="min-w-0 rounded-lg border border-dashed bg-background p-3">
          <FigureView figure={parsed.ok ? parsed.spec : saved} />
        </div>
      )}
      {!value.removed && (refused || !parsed.ok) && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t("invalid")}
        </p>
      )}
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          {...register("figure.removed")}
          className="size-6 shrink-0 accent-primary"
        />
        {t("remove")}
      </label>
      <div
        className={
          value.removed ? "hidden" : "grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2"
        }
      >
        {figureFields(saved).map((field, index) => {
          const id = `${idPrefix}-${String(index)}`;
          const label = t(`fields.${field.label}`, field.params);
          const name = `figure.values.${String(index)}` as `figure.values.${number}`;
          return field.kind === "check" ? (
            <label key={id} className="flex min-h-11 items-center gap-3 text-sm">
              <input
                type="checkbox"
                {...register(name)}
                defaultChecked={figureValues(saved)[index] === "1"}
                className="size-6 shrink-0 accent-primary"
              />
              {label}
            </label>
          ) : (
            <Field
              key={id}
              id={id}
              label={label}
              error={marked.has(index) ? t("fieldInvalid") : undefined}
            >
              {(a11y) => (
                <input
                  id={id}
                  type="text"
                  inputMode={field.kind === "number" ? "decimal" : undefined}
                  {...register(name)}
                  defaultValue={figureValues(saved)[index]}
                  maxLength={
                    field.kind === "number"
                      ? 20
                      : (MAX_LENGTH[field.label] ?? LABEL_LENGTH)
                  }
                  {...a11y}
                  className={inputClass}
                />
              )}
            </Field>
          );
        })}
      </div>
    </fieldset>
  );
}
