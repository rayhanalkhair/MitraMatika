"use client";

import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { FormProvider, type FieldError } from "react-hook-form";
import { createGenerationRequestAction } from "@/features/generation/actions/create-request";
import { FormError } from "@/components/forms/FormError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { formDataOf } from "@/lib/forms/form-data";
import { ANSWER_ROWS, type AnswerRowKey, type AnswerRows } from "@/lib/question-types";
import { useActionForm } from "@/lib/forms/use-action-form";
import { choiceClass } from "./choice-class";
import {
  CompositionRows,
  type CompositionKind,
  type DailyQuota,
  type StimulusSetRow,
} from "./CompositionRows";
import { LevelPicker } from "./LevelPicker";
import { SourcePicker } from "./SourcePicker";
import { StepCard } from "./StepCard";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";
import { TopicErrorContext } from "./topic-error-context";
import {
  initialGenerationState,
  type GenerationFieldName,
} from "@/features/generation/schema/form-state";
import {
  DEFAULT_ERROR_KEYS,
  DIFFICULTIES,
  generationFormDefaults,
  generationFormSchema,
} from "@/features/generation/schema/request-input";

// The rows a request may hold: multiple choice, then each other type or variant.
const COMPOSITION_ROWS: { type: CompositionKind }[] = [
  { type: "multiple_choice" },
  ...ANSWER_ROWS.map((row) => ({ type: row.kind })),
];

// The answer rows cut to a total: what the daily remainder no longer fits is left out.
function fittedRows(rows: AnswerRows, total: number): Record<AnswerRowKey, number> {
  let left = total;
  const fitted = {} as Record<AnswerRowKey, number>;
  for (const row of ANSWER_ROWS) {
    fitted[row.key] = Math.min(rows[row.key] ?? 0, left);
    left -= fitted[row.key];
  }
  return fitted;
}

// A change to any "Dari materi" field (or the source itself) re-checks the one material error,
// once the form was submitted; going back to the topic drops it.
const MATERIAL_ERROR = ["material"] as const;
const DEPENDENT_FIELDS = {
  source: MATERIAL_ERROR,
  materialId: MATERIAL_ERROR,
  materialScope: MATERIAL_ERROR,
  sectionIds: MATERIAL_ERROR,
  pages: MATERIAL_ERROR,
};

const submitClass =
  "inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-lg bg-primary px-8 py-3 text-base font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:opacity-60 md:w-auto md:self-start";

/**
 * Validated in the browser with React Hook Form over `generationFormSchema`; the Server Action
 * parses the posted FormData with the same schema. The topic comes from the picker (`children`,
 * rendered by the page), which sets the form's `topic` value through the form context.
 */
export function GenerationForm({
  children,
  gradeSlot,
  selectedTopic,
  selectedCount = null,
  selectedRows,
  returnTo,
  materials,
  materialsTruncated = false,
  quota = null,
  pictures = false,
}: {
  // Whether decorative pictures are offered at all.
  pictures?: boolean;
  children: ReactNode;
  gradeSlot?: ReactNode;
  // The topic in the URL when the page rendered (the picker keeps the form in step afterwards).
  selectedTopic: string | null;
  // The count in the URL, from "Buat n soal lagi" on the review page.
  selectedCount?: number | null;
  // The isian singkat rows in the URL, from the same links.
  selectedRows?: AnswerRows;
  // The teacher's materials ready for "Dari materi"; without it the form has no source step.
  materials?: GenerationMaterial[];
  // More materials exist than the picker lists.
  materialsTruncated?: boolean;
  // What is left of today's limit; null when it could not be read.
  quota?: DailyQuota | null;
  // The assessment editor this page was opened from (already checked by the page); the action
  // checks it again and keeps it on the status page, so the teacher can go back.
  returnTo?: string;
}) {
  const t = useTranslations("generate");
  const format = useFormatter();
  // Choosing a topic rewrites the URL (router.replace) without returnTo, and the page then renders
  // this form without the prop: keep the first value for as long as the form stays mounted.
  const [back, setBack] = useState(returnTo);
  if (returnTo !== undefined && returnTo !== back) setBack(returnTo);
  const { form, formRef, state, pending, onSubmit } = useActionForm({
    schema: generationFormSchema,
    defaultValues: generationFormDefaults(
      selectedTopic,
      selectedCount,
      selectedRows && fittedRows(selectedRows, selectedCount ?? 5),
    ),
    action: createGenerationRequestAction,
    initialState: initialGenerationState,
    // What the browser would post: the picker's hidden topic, returnTo and the visible branch only.
    toPayload: (_values, element) => formDataOf(element),
    fieldErrorsOf: (current) => current.fieldErrors,
    dependentErrorPaths: DEPENDENT_FIELDS,
  });
  const { register } = form;
  const { errors, defaultValues: initial } = form.formState;

  // The composition: a count per row. The total is posted as `count`, the other rows as fields of
  // their own, and the rest is multiple choice. The start value is the form's default,
  // kept inside what is left today.
  const [counts, setCounts] = useState<Record<string, number | undefined>>(() => {
    const wanted = Number(initial?.count) || 5;
    const start = quota ? Math.min(wanted, Math.max(0, quota.remaining)) : wanted;
    const asked: AnswerRows = Object.fromEntries(
      ANSWER_ROWS.map((row) => [row.key, Number(initial?.[row.key]) || 0]),
    );
    const rows = fittedRows(asked, start);
    const taken = ANSWER_ROWS.reduce((sum, row) => sum + rows[row.key], 0);
    return Object.fromEntries([
      ["multiple_choice", start - taken],
      ...ANSWER_ROWS.map((row) => [row.kind, rows[row.key]]),
    ]) as Record<string, number | undefined>;
  });
  const [sets, setSets] = useState<StimulusSetRow[]>([]);
  const totalOf = (
    rowCounts: Record<string, number | undefined>,
    setRows: readonly StimulusSetRow[],
  ) =>
    COMPOSITION_ROWS.reduce((sum, row) => sum + (rowCounts[row.type] ?? 0), 0) +
    setRows.reduce((sum, set) => sum + set.count, 0);
  const total = totalOf(counts, sets);
  const posted = (set: StimulusSetRow) => `${set.kind}:${String(set.count)}`;
  const overRemainder = quota !== null && total > quota.remaining;
  const changeCount = (type: CompositionKind, count: number) => {
    const next: Record<string, number | undefined> = { ...counts, [type]: count };
    setCounts(next);
    for (const row of ANSWER_ROWS) form.setValue(row.key, String(next[row.kind] ?? 0));
    setTotal(totalOf(next, sets));
  };
  const changeSets = (next: StimulusSetRow[]) => {
    setSets(next);
    form.setValue("sets", next.map(posted));
    setTotal(totalOf(counts, next));
  };
  function setTotal(sum: number) {
    form.setValue("count", String(sum), { shouldValidate: form.formState.isSubmitted });
  }

  // `material` is an error of several fields together, not a field of its own.
  const fieldErrors = errors as Partial<Record<GenerationFieldName, FieldError>>;
  const errorText = (field: GenerationFieldName): string | undefined => {
    const message = fieldErrors[field]?.message;
    if (message === undefined) return undefined;
    // Client keys come from the schema, server keys from the action: both are catalog keys.
    type Key = Parameters<typeof t>[0];
    const key = t.has(`errors.${message}` as Key) ? message : DEFAULT_ERROR_KEYS[field];
    return t(`errors.${key}` as Key);
  };
  const topicError = errorText("topic");
  const materialError = errorText("material");
  const countError = errorText("count");
  const difficultyError = errorText("difficulty");
  // The source step comes after the grade when the page offers materials.
  const offset = materials ? 1 : 0;

  return (
    <FormProvider {...form}>
      <form
        ref={formRef}
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-4 sm:gap-6"
      >
        <input type="hidden" name="grade" value="8" />
        {back ? <input type="hidden" name="returnTo" value={back} /> : null}
        <StepCard step={1} title={t("steps.grade")}>
          {gradeSlot}
        </StepCard>

        {materials && (
          <StepCard step={2} title={t("steps.source")}>
            <SourcePicker
              materials={materials}
              truncated={materialsTruncated}
              errorId={materialError ? "error-material" : undefined}
            />
            {materialError && (
              <p id="error-material" role="alert" className="text-sm text-destructive">
                {materialError}
              </p>
            )}
          </StepCard>
        )}

        <StepCard step={2 + offset} title={t("steps.topic")}>
          <TopicErrorContext.Provider value={topicError ? "error-topic" : undefined}>
            {children}
          </TopicErrorContext.Provider>
          {topicError && (
            <p id="error-topic" role="alert" className="text-sm text-destructive">
              {topicError}
            </p>
          )}
        </StepCard>

        <StepCard step={3 + offset} title={t("steps.count")}>
          <fieldset
            aria-describedby={countError ? "error-count" : undefined}
            data-invalid={countError ? "true" : undefined}
            className="flex flex-col gap-2"
          >
            <legend className="sr-only">{t("quantityLegend")}</legend>
            {/* The total is what the Server Action reads; the rows only change it. */}
            <input type="hidden" {...register("count")} value={String(total)} />
            {ANSWER_ROWS.map((row) => (
              <input
                key={row.key}
                type="hidden"
                {...register(row.key)}
                value={String(counts[row.kind] ?? 0)}
              />
            ))}
            {sets.map((set) => (
              <input key={set.id} type="hidden" name="sets" value={posted(set)} />
            ))}
            <CompositionRows
              sets={sets}
              onSetsChange={changeSets}
              rows={COMPOSITION_ROWS}
              counts={counts}
              onChange={changeCount}
              quota={quota}
            />
            <p className="text-sm text-muted-foreground">
              {t("composition.hitunganHint")}
            </p>
            {countError && (
              <p id="error-count" role="alert" className="text-sm text-destructive">
                {countError}
              </p>
            )}
          </fieldset>
        </StepCard>

        <StepCard step={4 + offset} title={t("steps.difficulty")}>
          <fieldset
            aria-describedby={difficultyError ? "error-difficulty" : undefined}
            data-invalid={difficultyError ? "true" : undefined}
            className="flex flex-col gap-2"
          >
            <legend className="sr-only">{t("difficultyLegend")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {DIFFICULTIES.map((level) => (
                <div key={level}>
                  <input
                    type="radio"
                    {...register("difficulty")}
                    id={`difficulty-${level}`}
                    value={level}
                    defaultChecked={initial?.difficulty === level}
                    className="peer sr-only"
                  />
                  <label htmlFor={`difficulty-${level}`} className={choiceClass}>
                    {t(`difficulties.${level}`)}
                  </label>
                </div>
              ))}
            </div>
            {difficultyError && (
              <p id="error-difficulty" role="alert" className="text-sm text-destructive">
                {difficultyError}
              </p>
            )}
          </fieldset>
        </StepCard>

        <StepCard step={5 + offset} title={t("steps.level")}>
          <LevelPicker pictures={pictures} />
        </StepCard>

        <FormError message={state.error ? t(`formErrors.${state.error}`) : undefined} />
        {state.activeRequestId && (
          <p
            role="status"
            className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
          >
            {t("activeRequest")}{" "}
            <Link
              href={`/generate/${state.activeRequestId}`}
              className="font-semibold underline underline-offset-4"
            >
              {t("openActiveRequest")}
            </Link>
          </p>
        )}
        {state.dailyLimit && (
          <p
            role="alert"
            className="rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground"
          >
            {t("dailyLimit", {
              ...state.dailyLimit,
              time: format.dateTime(new Date(state.dailyLimit.resetsAt), {
                dateStyle: "long",
                timeStyle: "short",
              }),
            })}
          </p>
        )}

        <SubmitButton
          pending={pending}
          disabled={
            total < 1 || overRemainder || (quota !== null && quota.remaining <= 0)
          }
          label={t("submit")}
          pendingLabel={t("submitting")}
          className={submitClass}
          spinner
        />
      </form>
    </FormProvider>
  );
}
