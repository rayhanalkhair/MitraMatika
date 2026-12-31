"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { FormProvider, type FieldError } from "react-hook-form";
import { createGenerationRequestAction } from "@/features/generation/actions/create-request";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { formDataOf } from "@/lib/forms/form-data";
import { DEFAULT_GRADE, GRADE_KEY, type Grade } from "@/lib/grades";
import { ANSWER_ROWS, type AnswerRowKey, type AnswerRows } from "@/lib/question-types";
import { useActionForm } from "@/lib/forms/use-action-form";
import {
  type CompositionKind,
  type DailyQuota,
  type StimulusSetRow,
} from "./CompositionRows";
import { postedSet, QuestionsStep } from "./QuestionsStep";
import { StepNav, STEPS, type StepName } from "./StepNav";
import {
  primaryStepClass,
  secondaryStepClass,
  StepPanel,
  type StepFocus,
} from "./StepPanel";
import { RequestNotices, RequestSummary, type TopicName } from "./SummaryStep";
import { TopicStep } from "./TopicStep";
import { useMaterialTopic } from "./use-material-topic";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";
import {
  initialGenerationState,
  type GenerationFieldName,
} from "@/features/generation/schema/form-state";
import {
  DEFAULT_ERROR_KEYS,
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

// What "Lanjut" checks on each step, and so where an error of the request belongs.
const STEP_FIELDS = {
  topic: ["material", "topic"],
  questions: ["count", "difficulty"],
} as const;

function stepOfErrors(
  errors: Partial<Record<GenerationFieldName, unknown>>,
): "topic" | "questions" | null {
  if (STEP_FIELDS.topic.some((field) => errors[field])) return "topic";
  return STEP_FIELDS.questions.some((field) => errors[field]) ? "questions" : null;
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

/**
 * Validated in the browser with React Hook Form over `generationFormSchema`; the Server Action
 * parses the posted FormData with the same schema. The topic comes from the picker (`children`,
 * rendered by the page), which sets the form's `topic` value through the form context.
 */
export function GenerationForm({
  children,
  grade = DEFAULT_GRADE,
  gradeSlot,
  selectedTopic,
  selectedCount = null,
  selectedRows,
  returnTo,
  materials,
  materialsTruncated = false,
  quota = null,
  pictures = false,
  topics = [],
}: {
  // The catalogue's topics, to name the chosen one.
  topics?: readonly TopicName[];
  // Whether decorative pictures are offered at all.
  pictures?: boolean;
  children: ReactNode;
  // The grade in the URL; `topics` and the picker are of this grade.
  grade?: Grade;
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
  const tStep = useTranslations("generate.stepper");
  // Choosing a topic rewrites the URL (router.replace) without returnTo, and the page then renders
  // this form without the prop: keep the first value for as long as the form stays mounted.
  const [back, setBack] = useState(returnTo);
  if (returnTo !== undefined && returnTo !== back) setBack(returnTo);
  // Cut to what is left today once, so the summary, the fields and what is posted all agree.
  const wanted = selectedCount ?? 5;
  const startCount = quota ? Math.min(wanted, Math.max(0, quota.remaining)) : wanted;
  const startRows = fittedRows(selectedRows ?? {}, startCount);
  const { form, formRef, state, pending, onSubmit } = useActionForm({
    schema: generationFormSchema,
    defaultValues: generationFormDefaults(selectedTopic, startCount, startRows, grade),
    action: createGenerationRequestAction,
    initialState: initialGenerationState,
    // What the browser would post: the picker's hidden topic, returnTo and the visible branch only.
    toPayload: (_values, element) => formDataOf(element),
    fieldErrorsOf: (current) => current.fieldErrors,
    dependentErrorPaths: DEPENDENT_FIELDS,
  });
  const { errors } = form.formState;
  useEffect(() => {
    form.setValue("grade", GRADE_KEY[grade]);
  }, [form, grade]);

  // The composition: a count per row. The total is posted as `count`, the other rows as fields of
  // their own, and the rest is multiple choice.
  const [counts, setCounts] = useState<Record<string, number | undefined>>(() => {
    const taken = ANSWER_ROWS.reduce((sum, row) => sum + startRows[row.key], 0);
    return Object.fromEntries([
      ["multiple_choice", startCount - taken],
      ...ANSWER_ROWS.map((row) => [row.kind, startRows[row.key]]),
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
  const overRemainder = quota !== null && total > quota.remaining;
  const noneLeft = quota !== null && quota.remaining <= 0;
  const changeCount = (type: CompositionKind, count: number) => {
    const next: Record<string, number | undefined> = { ...counts, [type]: count };
    setCounts(next);
    for (const row of ANSWER_ROWS) form.setValue(row.key, String(next[row.kind] ?? 0));
    setTotal(totalOf(next, sets));
  };
  const changeSets = (next: StimulusSetRow[]) => {
    setSets(next);
    form.setValue("sets", next.map(postedSet));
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
  const [step, setStep] = useState<StepName>("topic");
  // A new object each time, so the same step can be asked for focus again.
  const [focus, setFocus] = useState<{ to: StepName; on?: StepFocus } | null>(null);

  // Set by a submit and by a server answer: its errors open the step that holds them.
  const routeErrors = useRef(false);
  const open = (to: StepName, on?: StepFocus) => {
    routeErrors.current = false;
    setStep(to);
    setFocus(on ? { to, on } : { to });
  };
  useEffect(() => {
    if (state !== initialGenerationState) routeErrors.current = true;
  }, [state]);
  const openErrorStep = useEffectEvent(() => {
    const to = stepOfErrors(fieldErrors);
    if (!routeErrors.current || !to) return;
    routeErrors.current = false;
    setStep(to);
    setFocus({ to, on: "invalid" });
  });
  useEffect(() => {
    openErrorStep();
  }, [errors]);

  const material = useMaterialTopic(form.control);
  const materialTopicTitle =
    material.topicKey === null
      ? undefined
      : (topics.find((topic) => topic.stableKey === material.topicKey)?.title ??
        material.found?.title);

  // The material selection whose topic is waited for, and the step to open once it is known.
  const waiting = useRef<{ key: string | null; to: StepName } | null>(null);
  // Forward runs the check of each step on the way and opens the first one that fails.
  const goTo = async (to: StepName) => {
    const from = STEPS.indexOf(step);
    for (const name of STEPS.slice(from, STEPS.indexOf(to))) {
      if (name === "summary") break;
      if (name === "topic" && material.pending) {
        waiting.current = { key: material.key, to };
        return;
      }
      // An incomplete material selection has no topic yet: only the material is at fault.
      const fields =
        name === "topic" && material.fromMaterial && !material.complete
          ? ["material"]
          : STEP_FIELDS[name];
      // `material` is the path of a cross-field issue, not a field name.
      const valid = await form.trigger(fields as unknown as "topic"[]);
      if (!valid || (name === "questions" && (overRemainder || noneLeft))) {
        open(name, !valid || name === step ? "invalid" : undefined);
        return;
      }
    }
    open(to);
  };
  const next = () => goTo(step === "topic" ? "questions" : "summary");
  const continueWaiting = useEffectEvent(() => {
    const awaited = waiting.current;
    if (awaited === null || material.pending) return;
    waiting.current = null;
    // Moving on is only right for the selection the teacher pressed it on.
    if (awaited.key === material.key) void goTo(awaited.to);
  });
  useEffect(() => {
    continueWaiting();
  }, [material.pending, material.key]);

  const panel = (name: StepName) => ({
    title: tStep(name),
    active: step === name,
    focus: focus?.to === name ? focus : null,
  });

  return (
    <FormProvider {...form}>
      <form
        ref={formRef}
        onSubmit={(event) => {
          if (step === "summary") {
            routeErrors.current = true;
            onSubmit(event);
            return;
          }
          // Enter in a field: the step's own "Lanjut", never a request.
          event.preventDefault();
          void next();
        }}
        noValidate
        className="flex flex-col gap-4 sm:gap-6"
      >
        <input type="hidden" name="grade" value={GRADE_KEY[grade]} />
        {back ? <input type="hidden" name="returnTo" value={back} /> : null}
        <StepNav step={step} onOpen={(to) => void goTo(to)} />

        <div
          className={
            step === "summary"
              ? undefined
              : "xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-6"
          }
        >
          <div className="min-w-0">
            <StepPanel {...panel("topic")}>
              <TopicStep
                gradeSlot={gradeSlot}
                materials={materials}
                materialsTruncated={materialsTruncated}
                materialError={materialError}
                topicError={topicError}
                material={material}
                materialTopicTitle={materialTopicTitle}
              >
                {children}
              </TopicStep>
              <div className="flex flex-col sm:flex-row sm:justify-end">
                <button
                  type="button"
                  className={primaryStepClass}
                  onClick={() => void next()}
                >
                  {tStep("toQuestions")}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </StepPanel>

            <StepPanel {...panel("questions")}>
              <QuestionsStep
                rows={COMPOSITION_ROWS}
                counts={counts}
                onCountChange={changeCount}
                sets={sets}
                onSetsChange={changeSets}
                total={total}
                quota={quota}
                pictures={pictures}
                countError={countError}
                difficultyError={difficultyError}
              />
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  className={secondaryStepClass}
                  onClick={() => {
                    open("topic");
                  }}
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  {tStep("backToTopic")}
                </button>
                <button
                  type="button"
                  className={primaryStepClass}
                  disabled={noneLeft}
                  onClick={() => void next()}
                >
                  {tStep("toSummary")}
                  <ArrowRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </StepPanel>

            <StepPanel {...panel("summary")}>
              <div className="rounded-lg border border-border bg-card p-4 shadow-card sm:p-6">
                <RequestSummary
                  topics={topics}
                  materials={materials}
                  quota={quota}
                  pictures={pictures}
                  onEdit={(to) => {
                    open(to, "first");
                  }}
                />
              </div>
              <RequestNotices state={state} />
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  className={secondaryStepClass}
                  onClick={() => {
                    open("questions");
                  }}
                >
                  <ArrowLeft aria-hidden="true" className="size-4" />
                  {tStep("backToQuestions")}
                </button>
                <SubmitButton
                  pending={pending}
                  disabled={total < 1 || overRemainder || noneLeft}
                  label={t("submit")}
                  pendingLabel={t("submitting")}
                  className={primaryStepClass}
                  spinner
                />
              </div>
            </StepPanel>
          </div>
          {step !== "summary" && (
            <aside
              aria-label={t("summary.panel")}
              className="hidden rounded-lg border border-border bg-card p-4 shadow-card xl:sticky xl:top-20 xl:block"
            >
              <RequestSummary
                topics={topics}
                materials={materials}
                quota={quota}
                pictures={pictures}
              />
            </aside>
          )}
        </div>
      </form>
    </FormProvider>
  );
}
