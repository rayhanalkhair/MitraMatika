"use client";

// The fields of a question of any type, with the live preview: the editor of a saved question and
// the form for a new one draw the same ones.
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import {
  get,
  useFieldArray,
  useFormState,
  useWatch,
  type UseFormReturn,
} from "react-hook-form";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Field } from "@/components/forms/Field";
import { inputClass, textAreaClass } from "@/components/forms/field-styles";
import { MathText } from "@/components/math/MathText";
import { splitMath } from "@/components/math/split-math";
import { destructiveTextClass } from "@/components/ui/destructive";
import type { FigureSpec } from "@/features/figures/spec";
import type { AnswerRules } from "@/lib/answer-rules";
import { withPlainMath } from "@/lib/math/plain-math";
import { cn } from "@/lib/utils";
import {
  COMPLEX_EDIT_LIMITS,
  EDIT_LIMITS,
  type EditFormValues,
  type EditInput,
} from "../schema/edit-input";
import { AnswerRuleFold } from "./editors/answer-rules";
import { ComplexChoiceFields } from "./editors/complex-choice";
import { EssayFields } from "./editors/essay";
import { FigureFields } from "./editors/figure";
import { MatchingFields } from "./editors/matching";
import type { RowControls } from "./editors/row-controls";
import { ShortAnswerFields } from "./editors/short-answer";
import { TwoTierReasonFields } from "./editors/two-tier";
import { UnitField } from "./editors/unit";

const optionPath = (index: number) =>
  `options.${String(index)}.textMd` as `options.${number}.textMd`;
const stepPath = (index: number) =>
  `steps.${String(index)}.textMd` as `steps.${number}.textMd`;

export const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";
const ICON_BUTTON =
  "inline-flex size-11 items-center justify-center rounded-lg border border-input bg-card text-foreground transition-colors duration-150 hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60";

// The value once the typing pauses, so what hangs on it does not move at every key.
function useSettled(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, 500);
    return () => {
      clearTimeout(timer);
    };
  }, [value]);
  return settled;
}

/** A field's text as it will be shown; drawn only when it holds a formula. */
function Preview({ text = "", own }: { text?: string; own: boolean }) {
  const t = useTranslations("review.edit");
  const settled = useSettled(text);
  const shown = own ? withPlainMath(settled) : settled;
  if (splitMath(shown).every((segment) => segment.kind === "text")) return null;
  return (
    <div className="min-w-0 rounded-lg border border-dashed bg-background p-3">
      <p className="mb-1 text-xs font-medium text-muted-foreground">{t("preview")}</p>
      <div className="min-w-0 break-words">
        <MathText text={shown} />
      </div>
    </div>
  );
}
export function QuestionFields({
  form,
  rows,
  rule,
  stimulusMd,
  figure,
  figureRefused = false,
  own = false,
  rowControls,
  onStepsChange,
}: {
  form: UseFormReturn<EditFormValues, unknown, EditInput>;
  /** What is drawn: the type, how many rows of each kind, and the text they start with. */
  rows: EditFormValues;
  /** What the answer rule starts from: the saved question's, or the teacher's default. */
  rule: { from: "stored" | "default"; rules: AnswerRules | null };
  /** The text a question shares with its set. */
  stimulusMd?: string;
  figure?: FigureSpec;
  figureRefused?: boolean;
  /**
   * A question the teacher wrote: typed in plain maths, the Pembahasan optional, and the marked
   * option of a choice is its answer.
   */
  own?: boolean;
  /** Adding and removing statements, where their number is not fixed. */
  rowControls?: { statements?: RowControls; matching?: RowControls };
  onStepsChange: () => void;
}) {
  const t = useTranslations("review.edit");
  const tRules = useTranslations("answerRules");
  const base = useId();
  const short = rows.type === "short_answer";
  const complex = rows.type === "complex_choice";
  const essay = rows.type === "essay";
  const matching = rows.type === "matching";
  const twoTier = rows.type === "two_tier";
  // The answer tier of a two-tier question is edited like a pilihan ganda.
  const multipleChoice = rows.type === undefined || twoTier;
  const { register, control } = form;
  const { errors, submitCount, isSubmitted } = useFormState({ control });
  const {
    fields: stepFields,
    append,
    remove,
    move,
  } = useFieldArray({
    control,
    name: "steps",
    keyName: "fieldKey",
  });
  const values = useWatch({ control });
  const answerRules = useWatch({ control, name: "answerRules" });

  /**
   * The text of a field's error, saying which problem it is: the server's "math" refusal, an
   * empty value (`required`: the sentence of that field), a value over its limit (with the limit
   * and the count), else the generic sentence. Read from the typed value, so the browser's and
   * the server's refusals of a field read the same.
   */
  const errorText = (
    name: string,
    limit: number,
    required?: string,
  ): string | undefined => {
    const error: unknown = get(errors, name);
    if (!error) return undefined;
    if ((error as { message?: unknown }).message === "math") return t("fieldMath");
    const value: unknown = get(values, name);
    const length =
      typeof value === "string" ? (own ? withPlainMath(value) : value).trim().length : 0;
    if (length === 0 && required) return required;
    if (length > limit) return t("fieldTooLong", { max: limit, count: length });
    return t("fieldInvalid");
  };
  const stepsError =
    errors.steps?.root || errors.root?.steps
      ? t("fieldStepsTooMany", { limit: EDIT_LIMITS.maxSteps })
      : undefined;

  const ids = {
    stem: `${base}-stem`,
    answer: `${base}-answer`,
    explanation: `${base}-explanation`,
    steps: `${base}-steps`,
    key: `${base}-key`,
  };
  const optionTexts = values.options ?? [];
  const stepTexts = values.steps ?? [];
  const atStepLimit = stepFields.length >= EDIT_LIMITS.maxSteps;
  const ruleFold = (
    <AnswerRuleFold
      start={rule}
      value={answerRules}
      unit={values.unit}
      texts={[values.stemMd, stimulusMd]}
      amountError={
        get(errors, "answerRules.amount") ? tRules("amountInvalid") : undefined
      }
      attempt={submitCount}
      onChange={(next) => {
        form.setValue("answerRules", next, {
          shouldDirty: true,
          shouldValidate: isSubmitted,
        });
      }}
    />
  );

  return (
    <>
      <div className="flex min-w-0 flex-col gap-2">
        <Field
          id={ids.stem}
          label={t("stem")}
          error={errorText("stemMd", EDIT_LIMITS.stem, t("fieldRequiredStem"))}
        >
          {(a11y) => (
            <textarea
              id={ids.stem}
              {...register("stemMd")}
              defaultValue={rows.stemMd}
              rows={4}
              maxLength={EDIT_LIMITS.stem}
              {...a11y}
              className={cn(textAreaClass, "h-32")}
            />
          )}
        </Field>
        <Preview text={values.stemMd} own={own} />
      </div>

      {figure && rows.figure && (
        <FigureFields
          saved={figure}
          value={{
            values: values.figure?.values ?? rows.figure.values,
            removed: values.figure?.removed ?? false,
          }}
          register={register}
          refused={figureRefused}
          idPrefix={`${base}-figure`}
        />
      )}

      {complex && rows.variant && rows.statements && (
        <ComplexChoiceFields
          register={register}
          variant={rows.variant}
          saved={rows.statements}
          controls={rowControls?.statements}
          errorText={errorText}
          countError={
            (get(errors, "statements.message") ?? get(errors, "statements.root.message"))
              ? t("fieldCorrectCount", { min: COMPLEX_EDIT_LIMITS.minCorrect })
              : undefined
          }
          preview={(index) => (
            <Preview text={values.statements?.[index]?.textMd} own={own} />
          )}
        />
      )}

      {matching && (
        <MatchingFields
          register={register}
          control={control}
          saved={rows}
          controls={rowControls?.matching}
          errorText={errorText}
          pairError={
            (get(errors, "premises.message") ?? get(errors, "premises.root.message"))
              ? t("fieldPairs")
              : undefined
          }
          texts={values.responses ?? []}
          preview={(list, index) => (
            <Preview text={values[list]?.[index]?.textMd} own={own} />
          )}
        />
      )}

      {multipleChoice && (
        <fieldset
          aria-describedby={errors.correctLabel ? ids.key : undefined}
          data-invalid={errors.correctLabel ? "true" : undefined}
          className="flex min-w-0 flex-col gap-4"
        >
          <legend className="mb-1 font-heading text-sm font-semibold">
            {t("options")}
          </legend>
          {errors.correctLabel && (
            <p id={ids.key} className="text-sm text-destructive">
              {t("fieldRequiredKey")}
            </p>
          )}
          {rows.options.map((option, index) => {
            const id = `${base}-option-${option.label}`;
            return (
              <div key={option.label} className="flex min-w-0 items-start gap-3">
                <input
                  type="radio"
                  {...register("correctLabel")}
                  value={option.label}
                  defaultChecked={rows.correctLabel === option.label}
                  aria-label={t("keyOption", { label: option.label })}
                  className="mt-3 size-6 shrink-0 accent-primary"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Field
                    id={id}
                    label={t("optionLabel", { label: option.label })}
                    error={errorText(
                      optionPath(index),
                      EDIT_LIMITS.option,
                      t("fieldRequiredOption", { label: option.label }),
                    )}
                  >
                    {(a11y) => (
                      <input
                        id={id}
                        type="text"
                        {...register(optionPath(index))}
                        defaultValue={option.textMd}
                        maxLength={EDIT_LIMITS.option}
                        {...a11y}
                        className={inputClass}
                      />
                    )}
                  </Field>
                  <Preview text={optionTexts[index]?.textMd} own={own} />
                </div>
              </div>
            );
          })}
        </fieldset>
      )}

      {essay && (
        <EssayFields
          register={register}
          saved={rows}
          errorText={errorText}
          answerPreview={<Preview text={values.answerDisplayMd} own={own} />}
        >
          <UnitField register={register} saved={rows.unit} errorText={errorText} />
          {ruleFold}
        </EssayFields>
      )}

      {twoTier && (
        <TwoTierReasonFields
          register={register}
          saved={rows}
          errorText={errorText}
          keyError={errors.reasonLabel ? t("fieldRequiredReasonKey") : undefined}
          preview={(index) => (
            <Preview text={values.reasonOptions?.[index]?.textMd} own={own} />
          )}
        />
      )}

      {!complex && !essay && !matching && !(own && multipleChoice) && (
        <div className="flex min-w-0 flex-col gap-2">
          <Field
            id={ids.answer}
            label={t("answer")}
            error={errorText(
              "answerDisplayMd",
              EDIT_LIMITS.option,
              t("fieldRequiredAnswer"),
            )}
          >
            {(a11y) => (
              <input
                id={ids.answer}
                type="text"
                {...register("answerDisplayMd")}
                defaultValue={rows.answerDisplayMd}
                maxLength={EDIT_LIMITS.option}
                {...a11y}
                className={inputClass}
              />
            )}
          </Field>
          <Preview text={values.answerDisplayMd} own={own} />
        </div>
      )}

      {short && (
        <ShortAnswerFields register={register} saved={rows} errorText={errorText}>
          {ruleFold}
        </ShortAnswerFields>
      )}

      <div className="flex min-w-0 flex-col gap-2">
        <Field
          id={ids.explanation}
          label={own ? t("explanationOptional") : t("explanation")}
          error={errorText(
            "explanationMd",
            EDIT_LIMITS.explanation,
            own ? undefined : t("fieldRequiredExplanation"),
          )}
        >
          {(a11y) => (
            <textarea
              id={ids.explanation}
              {...register("explanationMd")}
              defaultValue={rows.explanationMd}
              rows={4}
              maxLength={EDIT_LIMITS.explanation}
              {...a11y}
              className={cn(textAreaClass, "h-32")}
            />
          )}
        </Field>
        <Preview text={values.explanationMd} own={own} />
      </div>

      <fieldset
        aria-describedby={`${ids.steps}-hint`}
        className="flex min-w-0 flex-col gap-4"
      >
        <legend className="mb-1 font-heading text-sm font-semibold">{t("steps")}</legend>
        <p id={`${ids.steps}-hint`} className="text-sm text-muted-foreground">
          {t("stepsHint", { limit: EDIT_LIMITS.maxSteps })}
        </p>
        {stepsError && <p className="text-sm text-destructive">{stepsError}</p>}
        <ol className="flex min-w-0 flex-col gap-3">
          {stepFields.map((field, index) => {
            const number = index + 1;
            const id = `${ids.steps}-${String(index)}`;
            return (
              <li key={field.fieldKey} className="flex min-w-0 flex-col gap-2">
                <Field
                  id={id}
                  label={t("stepLabel", { number })}
                  error={errorText(stepPath(index), EDIT_LIMITS.step)}
                >
                  {(a11y) => (
                    <textarea
                      id={id}
                      {...register(stepPath(index))}
                      defaultValue={field.textMd}
                      rows={2}
                      maxLength={EDIT_LIMITS.step}
                      {...a11y}
                      className={cn(textAreaClass, "h-32")}
                    />
                  )}
                </Field>
                <Preview text={stepTexts[index]?.textMd} own={own} />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    aria-label={t("moveStepUp", { number })}
                    disabled={index === 0}
                    onClick={() => {
                      onStepsChange();
                      move(index, index - 1);
                    }}
                    className={ICON_BUTTON}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("moveStepDown", { number })}
                    disabled={index === stepFields.length - 1}
                    onClick={() => {
                      onStepsChange();
                      move(index, index + 1);
                    }}
                    className={ICON_BUTTON}
                  >
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("removeStep", { number })}
                    onClick={() => {
                      onStepsChange();
                      remove(index);
                    }}
                    className={cn(ICON_BUTTON, destructiveTextClass)}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          disabled={atStepLimit}
          onClick={() => {
            onStepsChange();
            append({ textMd: "" });
          }}
          className={`${BUTTON} self-start border border-input bg-card text-foreground hover:bg-secondary`}
        >
          <Plus aria-hidden="true" className="size-4" />
          {t("addStep")}
        </button>
      </fieldset>
    </>
  );
}
