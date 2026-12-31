"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import {
  Controller,
  useForm,
  useWatch,
  type FieldPath,
  type Resolver,
} from "react-hook-form";
import { z } from "zod";
import { Field } from "@/components/forms/Field";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { Select } from "@/components/ui/select";
import type { FigureSpec } from "@/features/figures/spec";
import { COGNITIVE_LEVELS, COMPLEX_VARIANTS } from "@/lib/question-types";
import { useFocusFirstInvalid } from "@/lib/forms/focus-first-invalid";
import { editQuestionAction, type EditQuestionResult } from "../actions/edit-question";
import {
  complexChoiceEditFormSchema,
  editFormSchema,
  essayEditFormSchema,
  matchingEditFormSchema,
  shortAnswerEditFormSchema,
  twoTierEditFormSchema,
  type EditFormValues,
  type EditInput,
} from "../schema/edit-input";
import { figureChange, figureForm } from "./editors/figure";
import { BUTTON, QuestionFields } from "./QuestionFields";
import { cn } from "@/lib/utils";

// The keys are in the draft schema's order: a draft is compared with this as JSON.
const toForm = (input: EditInput, figure?: FigureSpec): EditFormValues => ({
  ...toFields(input),
  ...(figure ? { figure: figureForm(figure) } : {}),
});

const toFields = (input: EditInput): EditFormValues => {
  const steps = input.steps.map((textMd) => ({ textMd }));
  const level = input.level ?? "";
  // An isian singkat and a PG kompleks have no options; the form's key field is then unused.
  if (input.type === "complex_choice") {
    return {
      type: input.type,
      variant: input.variant,
      statements: input.statements,
      stemMd: input.stemMd,
      options: [],
      correctLabel: "A",
      answerDisplayMd: "",
      explanationMd: input.explanationMd,
      steps,
      level,
    };
  }
  if (input.type === "matching") {
    return {
      type: input.type,
      premises: input.premises,
      responses: input.responses,
      stemMd: input.stemMd,
      options: [],
      correctLabel: "A",
      answerDisplayMd: "",
      explanationMd: input.explanationMd,
      steps,
      level,
    };
  }
  if (input.type === "essay") {
    return {
      type: input.type,
      keyPoints: input.keyPoints.join("\n"),
      stemMd: input.stemMd,
      options: [],
      correctLabel: "A",
      answerDisplayMd: input.answerDisplayMd,
      explanationMd: input.explanationMd,
      steps,
      level,
    };
  }
  if (input.type === "two_tier") {
    return {
      type: input.type,
      reasonOptions: input.reasonOptions,
      reasonLabel: input.reasonLabel,
      stemMd: input.stemMd,
      options: input.options,
      correctLabel: input.correctLabel,
      answerDisplayMd: input.answerDisplayMd,
      explanationMd: input.explanationMd,
      steps,
      level,
    };
  }
  return input.type === "short_answer"
    ? {
        type: input.type,
        accepted: input.accepted.join("; "),
        unit: input.unit,
        stemMd: input.stemMd,
        options: [],
        correctLabel: "A",
        answerDisplayMd: input.answerDisplayMd,
        explanationMd: input.explanationMd,
        steps,
        level,
      }
    : {
        stemMd: input.stemMd,
        options: input.options,
        correctLabel: input.correctLabel,
        answerDisplayMd: input.answerDisplayMd,
        explanationMd: input.explanationMd,
        steps,
        level,
      };
};

const sameForm = (a: EditFormValues, b: EditFormValues) =>
  JSON.stringify(a) === JSON.stringify(b);

// Nothing outside React changes the draft, so there is nothing to subscribe to.
const noSubscription = () => () => undefined;

const draftKey = (questionId: string) => `question-edit-draft:${questionId}`;

// sessionStorage can be missing or throw (private window, blocked data): the draft is a convenience.
function readRawDraft(questionId: string): string | null {
  try {
    return window.sessionStorage.getItem(draftKey(questionId));
  } catch {
    return null;
  }
}

const label = z.enum(["A", "B", "C", "D"]);
const draftSchema = z.object({
  type: z
    .enum(["short_answer", "complex_choice", "essay", "matching", "two_tier"])
    .optional(),
  keyPoints: z.string().optional(),
  reasonOptions: z.array(z.object({ label, textMd: z.string() })).optional(),
  reasonLabel: label.optional(),
  accepted: z.string().optional(),
  unit: z.string().optional(),
  variant: z.enum(COMPLEX_VARIANTS).optional(),
  statements: z.array(z.object({ textMd: z.string(), correct: z.boolean() })).optional(),
  premises: z.array(z.object({ textMd: z.string(), response: z.string() })).optional(),
  responses: z.array(z.object({ textMd: z.string() })).optional(),
  stemMd: z.string(),
  options: z.array(z.object({ label, textMd: z.string() })),
  correctLabel: label,
  answerDisplayMd: z.string(),
  explanationMd: z.string(),
  steps: z.array(z.object({ textMd: z.string() })),
  level: z.enum(["", ...COGNITIVE_LEVELS]).optional(),
  figure: z
    .object({
      values: z.array(z.union([z.string(), z.boolean()])),
      removed: z.boolean(),
    })
    .optional(),
  // The row version of the question the draft was started from.
  baseRowVersion: z.number().int(),
});

function parseDraft(raw: string | null): { form: EditFormValues; base: number } | null {
  try {
    if (!raw) return null;
    const parsed = draftSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const { baseRowVersion, ...form } = parsed.data;
    return { form, base: baseRowVersion };
  } catch {
    return null;
  }
}

function writeDraft(questionId: string, form: EditFormValues | null, base = 0): void {
  try {
    if (form) {
      window.sessionStorage.setItem(
        draftKey(questionId),
        JSON.stringify({ ...form, baseRowVersion: base }),
      );
    } else window.sessionStorage.removeItem(draftKey(questionId));
  } catch {
    // Not stored: the edit still works.
  }
}

const TEXT_BUTTON = "min-h-11 font-semibold text-primary hover:underline";

type Failure =
  | "stale"
  | "notFound"
  | "trashed"
  | "notReady"
  | "regenerating"
  | "signedOut"
  | "invalid"
  | "invalidMath"
  | "generic";

/** A draft of an earlier visit: applied (same version) or only offered (an older version). */
type DraftNotice =
  { kind: "restored"; form: EditFormValues } | { kind: "older"; form: EditFormValues };

export function QuestionEditor({
  questionId,
  rowVersion,
  initial,
  figure,
  approved,
  banked,
  returnTo,
}: {
  questionId: string;
  // The row version the page was loaded at: the save is refused when the question moved on.
  rowVersion: number;
  initial: EditInput;
  figure?: FigureSpec;
  approved: boolean;
  banked: boolean;
  returnTo: string;
}) {
  const t = useTranslations("review.edit");
  const router = useRouter();
  const base = useId();
  const [saved] = useState(() => toForm(initial, figure));
  // The server render and the first browser render show the saved question; an unsaved draft of
  // an earlier visit is applied right after hydration (see the effect below).
  const short = saved.type === "short_answer";
  const complex = saved.type === "complex_choice";
  const essay = saved.type === "essay";
  const matching = saved.type === "matching";
  const twoTier = saved.type === "two_tier";
  const form = useForm<EditFormValues, unknown, EditInput>({
    // One form shape for every type; the schema of the saved question's type parses it.
    resolver: zodResolver(
      short
        ? shortAnswerEditFormSchema
        : complex
          ? complexChoiceEditFormSchema
          : essay
            ? essayEditFormSchema
            : matching
              ? matchingEditFormSchema
              : twoTier
                ? twoTierEditFormSchema
                : editFormSchema,
    ) as unknown as Resolver<EditFormValues, unknown, EditInput>,
    defaultValues: saved,
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: false,
  });
  const { setError, reset, control, formState } = form;
  const { isDirty, isSubmitting, submitCount } = formState;
  const values = useWatch({ control });
  const formRef = useRef<HTMLFormElement>(null);
  const [serverRefusals, setServerRefusals] = useState(0);
  useFocusFirstInvalid(formRef, submitCount + serverRefusals);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [figureRefused, setFigureRefused] = useState(false);
  const [leaving, setLeaving] = useState(false);

  // The unsaved draft of an earlier visit is read once, on the browser after hydration (the
  // server has no sessionStorage). Undefined until read; null when there is none to show.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const [draftNotice, setDraftNotice] = useState<DraftNotice | null | undefined>(
    undefined,
  );
  if (hydrated && draftNotice === undefined) {
    const parsedDraft = parseDraft(readRawDraft(questionId));
    // A draft without a level (stored before the field existed) keeps the saved one.
    // The figure's values go by position, so only a draft of this very version may carry them.
    const figureFits =
      parsedDraft?.base === rowVersion &&
      parsedDraft.form.figure?.values.length === saved.figure?.values.length;
    const draft = parsedDraft && {
      ...parsedDraft,
      form: {
        ...parsedDraft.form,
        level: parsedDraft.form.level ?? saved.level,
        figure: figureFits ? parsedDraft.form.figure : saved.figure,
      },
    };
    setDraftNotice(
      !draft ||
        draft.form.type !== saved.type ||
        draft.form.options.length !== saved.options.length ||
        draft.form.statements?.length !== saved.statements?.length ||
        draft.form.premises?.length !== saved.premises?.length ||
        draft.form.responses?.length !== saved.responses?.length ||
        sameForm(draft.form, saved)
        ? null
        : // A draft started on another version is never applied silently, only offered.
          { kind: draft.base === rowVersion ? "restored" : "older", form: draft.form },
    );
  }
  // A same-version draft is applied against the saved question (keepDefaultValues), so "changed"
  // still means "differs from what is saved".
  useEffect(() => {
    if (draftNotice?.kind === "restored") {
      reset(draftNotice.form, { keepDefaultValues: true });
    }
  }, [draftNotice, reset]);

  // The draft follows the form. Nothing is written (or cleared) before the form first differs
  // from the saved question, so an older draft waiting to be offered is not wiped on mount.
  const armed = useRef(false);
  useEffect(() => {
    if (!isDirty && !armed.current) return;
    armed.current = true;
    writeDraft(questionId, isDirty ? form.getValues() : null, rowVersion);
  }, [values, isDirty, questionId, rowVersion, form]);

  const clearNotices = () => {
    setFailure(null);
    setFigureRefused(false);
    setDraftNotice(null);
  };

  const discard = () => {
    writeDraft(questionId, null);
    reset(saved);
    clearNotices();
  };

  const useOlderDraft = () => {
    if (draftNotice?.kind !== "older") return;
    reset(draftNotice.form, { keepDefaultValues: true });
    setDraftNotice(null);
  };

  const onValid = async () => {
    setFailure(null);
    setFigureRefused(false);
    const current = form.getValues().figure;
    const change = figure && current ? figureChange(figure, current) : undefined;
    if (change && "invalid" in change) {
      setFigureRefused(true);
      setServerRefusals((count) => count + 1);
      setFailure("invalid");
      return;
    }
    let result: EditQuestionResult;
    try {
      // The values as the form holds them: the action parses them with the same schema.
      result = await editQuestionAction({
        questionId,
        expectedRowVersion: rowVersion,
        content: form.getValues(),
        ...(change?.figure === undefined ? {} : { figure: change.figure }),
      });
    } catch {
      result = { ok: false, reason: "generic" };
    }
    if (result.ok) {
      writeDraft(questionId, null);
      setLeaving(true);
      router.push(returnTo);
      return;
    }
    if (
      (result.reason === "invalid" || result.reason === "invalid_math") &&
      result.fields.length > 0
    ) {
      const message = result.reason === "invalid_math" ? "math" : "invalid";
      setFigureRefused(result.fields.includes("figure"));
      for (const path of result.fields) {
        // The server's paths are the form's own names; a refusal of the step count is the list's.
        setError(path === "steps" ? "root.steps" : (path as FieldPath<EditFormValues>), {
          type: "server",
          message,
        });
      }
      setServerRefusals((count) => count + 1);
      setFailure(result.reason === "invalid_math" ? "invalidMath" : "invalid");
      return;
    }
    setFailure(
      result.reason === "not_found"
        ? "notFound"
        : result.reason === "signed_out"
          ? "signedOut"
          : result.reason === "not_ready"
            ? "notReady"
            : result.reason === "invalid" ||
                result.reason === "invalid_math" ||
                result.reason === "findings" ||
                result.reason === "invalid_note"
              ? "generic"
              : result.reason,
    );
  };
  const onSubmit = form.handleSubmit(onValid, () => {
    setFailure("invalid");
  });

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-w-0 flex-col gap-6"
      onChange={clearNotices}
      onSubmit={(event) => {
        event.preventDefault();
        if (isDirty && !isSubmitting && !leaving) void onSubmit(event);
      }}
    >
      <p className="rounded-lg border bg-accent/60 p-3 text-sm font-medium text-secondary-foreground">
        {banked
          ? t("notices.banked")
          : approved
            ? t("notices.approved")
            : t("notices.checks")}
      </p>

      {draftNotice?.kind === "restored" && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card p-3 text-sm"
        >
          <span>{t("draftRestored")}</span>
          <button
            type="button"
            onClick={discard}
            className={cn(TEXT_BUTTON, "text-destructive")}
          >
            {t("discardDraft")}
          </button>
        </p>
      )}

      {draftNotice?.kind === "older" && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card p-3 text-sm"
        >
          <span>{t("draftOlder")}</span>
          <button type="button" onClick={useOlderDraft} className={TEXT_BUTTON}>
            {t("useDraft")}
          </button>
          <button
            type="button"
            onClick={discard}
            className={cn(TEXT_BUTTON, "text-destructive")}
          >
            {t("discardDraft")}
          </button>
        </p>
      )}

      {failure && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive bg-card p-3 text-sm font-medium text-destructive"
        >
          <span>{t(`errors.${failure}`)}</span>
          {failure === "stale" && (
            <button
              type="button"
              onClick={() => {
                setFailure(null);
                router.refresh();
              }}
              className={TEXT_BUTTON}
            >
              {t("reload")}
            </button>
          )}
        </div>
      )}

      <QuestionFields
        form={form}
        rows={saved}
        figure={figure}
        figureRefused={figureRefused}
        onStepsChange={clearNotices}
      />

      <Field id={`${base}-level`} label={t("level")}>
        {(a11y) => (
          <Controller
            control={control}
            name="level"
            render={({ field }) => (
              <Select
                id={`${base}-level`}
                name={field.name}
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                options={[
                  { value: "", label: t("levelNone") },
                  ...COGNITIVE_LEVELS.map((level) => ({
                    value: level,
                    label: level.toUpperCase(),
                  })),
                ]}
                {...a11y}
              />
            )}
          />
        )}
      </Field>

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={isSubmitting || leaving}
          onClick={() => {
            // Leaving on purpose throws the draft away; closing the tab by accident keeps it.
            writeDraft(questionId, null);
            router.push(returnTo);
          }}
          className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
        >
          {t("cancel")}
        </button>
        <SubmitButton
          pending={isSubmitting || leaving}
          disabled={!isDirty}
          label={t("save")}
          pendingLabel={t("saving")}
          className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
        />
      </div>
    </form>
  );
}
