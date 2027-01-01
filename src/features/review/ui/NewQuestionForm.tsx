"use client";

// The form of a question the teacher writes: what it is about, then its content with the same
// fields and preview as the editor. The unsaved text is kept in sessionStorage.
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { SearchableSelect } from "@/components/ui/combobox";
import { HintTip } from "@/components/ui/hint-tip";
import { Modal } from "@/components/ui/modal";
import { QUESTION_KIND_ICONS } from "@/components/ui/question-kind-icons";
import { Select } from "@/components/ui/select";
import type { AnswerRules } from "@/lib/answer-rules";
import { useFocusFirstInvalid } from "@/lib/forms/focus-first-invalid";
import { useLeaveGuard } from "@/lib/forms/use-leave-guard";
import { DEFAULT_GRADE, GRADE_KEY, GRADES, type Grade } from "@/lib/grades";
import {
  COGNITIVE_LEVELS,
  COMPLEX_VARIANTS,
  ENABLED_QUESTION_TYPES,
  MATCHING_LIMITS,
  OPTION_LABELS,
  responseLabel,
  type ComplexVariant,
  type EnabledQuestionType,
} from "@/lib/question-types";
import {
  createOwnQuestionAction,
  type CreateOwnQuestionResult,
} from "../actions/create-own-question";
import {
  COMPLEX_EDIT_LIMITS,
  editFormSchemaFor,
  type EditFormValues,
  type EditInput,
} from "../schema/edit-input";
import { blankQuestion, blankStatement, minStatements } from "./blank-question";
import type { RowControls } from "./editors/row-controls";
import { FindingsBox } from "./FindingsBox";
import { draftContent } from "./form-draft";
import { BUTTON, QuestionFields } from "./QuestionFields";

export interface OwnTopic {
  id: string;
  grade: Grade;
  title: string;
  /** The curriculum element, which groups the list. */
  element: string;
}

const DIFFICULTIES = ["mudah", "sedang", "sulit"] as const;
type Difficulty = (typeof DIFFICULTIES)[number];

interface About {
  grade: Grade;
  topicId: string;
  difficulty: Difficulty;
}

const DRAFT_KEY = "question-new-draft";
const LAST_KEY = "question-new-last";

const aboutSchema = z.object({
  grade: z.literal(GRADES),
  topicId: z.string(),
});
const draftSchema = z.object({
  questionId: z.uuid(),
  about: aboutSchema.extend({ difficulty: z.enum(DIFFICULTIES) }),
  content: z.object(draftContent(z.enum(["", ...OPTION_LABELS]))),
});

// Storage can be missing or throw (private window, blocked data): what it holds is a convenience.
function readStored<T>(
  storage: "sessionStorage" | "localStorage",
  key: string,
  schema: z.ZodType<T>,
): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(window[storage].getItem(key) ?? "null"));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function store(
  storage: "sessionStorage" | "localStorage",
  key: string,
  value: unknown,
): void {
  try {
    if (value === null) window[storage].removeItem(key);
    else window[storage].setItem(key, JSON.stringify(value));
  } catch {
    // Not stored: the form still works.
  }
}

const typeOf = (values: EditFormValues): EnabledQuestionType =>
  values.type ?? "multiple_choice";

// Whether anything was typed or marked: the level alone is not worth keeping.
function hasContent(values: EditFormValues): boolean {
  const blank = blankQuestion(typeOf(values), values.variant);
  return (
    JSON.stringify({ ...values, level: "" }) !== JSON.stringify({ ...blank, level: "" })
  );
}

const resolver: Resolver<EditFormValues, unknown, EditInput> = (values, ...rest) =>
  (
    zodResolver(editFormSchemaFor(values, true)) as unknown as Resolver<
      EditFormValues,
      unknown,
      EditInput
    >
  )(values, ...rest);

type Failure = "generic" | "signedOut" | "dailyLimit" | "invalid" | "invalidMath";

const CARD = "flex min-w-0 flex-col gap-4 rounded-lg border bg-card p-4 shadow-card";
const noSubscription = () => () => undefined;

interface Props {
  topics: OwnTopic[];
  /** The teacher's default answer rule; null when it could not be loaded. */
  answerDefaults: AnswerRules | null;
}

export function NewQuestionForm(props: Props) {
  const t = useTranslations("review.own");
  // Storage exists only in the browser, so the form is drawn there.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  return hydrated ? (
    <WritingForm {...props} />
  ) : (
    <p role="status" className="text-sm text-muted-foreground">
      {t("loading")}
    </p>
  );
}

function WritingForm({ topics, answerDefaults }: Props) {
  const t = useTranslations("review.own");
  const tEdit = useTranslations("review.edit");
  const tReview = useTranslations("review");
  const tPicker = useTranslations("buatSoal");
  const tTypes = useTranslations("generate.types");
  const router = useRouter();
  const base = useId();

  const grades = GRADES.filter((grade) => topics.some((topic) => topic.grade === grade));
  const fits = (grade: Grade, topicId: string) =>
    topics.some((topic) => topic.grade === grade && topic.id === topicId);

  const [start] = useState(() => {
    const draft = readStored("sessionStorage", DRAFT_KEY, draftSchema);
    const last = readStored("localStorage", LAST_KEY, aboutSchema);
    const wanted = draft?.about ?? last;
    const grade =
      wanted && grades.includes(wanted.grade)
        ? wanted.grade
        : grades.includes(DEFAULT_GRADE)
          ? DEFAULT_GRADE
          : grades[0];
    return {
      restored: draft !== null,
      questionId: draft?.questionId ?? crypto.randomUUID(),
      about: {
        grade,
        topicId: wanted && fits(grade, wanted.topicId) ? wanted.topicId : "",
        difficulty: draft?.about.difficulty ?? "sedang",
      } satisfies About,
      content:
        (draft?.content as EditFormValues | undefined) ??
        blankQuestion("multiple_choice"),
    };
  });

  const [about, setAbout] = useState<About>(start.about);
  const [questionId, setQuestionId] = useState(start.questionId);
  // Bumped when the fields must start again from the form's values.
  const [generation, setGeneration] = useState(0);
  const [restored, setRestored] = useState(start.restored);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [findings, setFindings] = useState<string[] | null>(null);
  const [note, setNote] = useState("");
  const [noteRefused, setNoteRefused] = useState(false);
  const [topicMissing, setTopicMissing] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [limit, setLimit] = useState(0);
  const [pending, setPending] = useState(false);
  const [refusals, setRefusals] = useState(0);

  const form = useForm<EditFormValues, unknown, EditInput>({
    resolver,
    defaultValues: start.content,
    mode: "onSubmit",
    reValidateMode: "onChange",
    shouldFocusError: false,
  });
  const { control } = form;
  useWatch({ control });
  const values = form.getValues();
  const type = typeOf(values);
  const dirty = hasContent(values);

  const formRef = useRef<HTMLFormElement>(null);
  useFocusFirstInvalid(formRef, refusals);
  const leave = useLeaveGuard(dirty);
  // A second click arrives before the disabled button is drawn.
  const sending = useRef(false);
  const again = useRef(false);

  const snapshot = JSON.stringify(dirty ? { questionId, about, content: values } : null);
  useEffect(() => {
    store("sessionStorage", DRAFT_KEY, JSON.parse(snapshot));
  }, [snapshot]);

  const clearNotices = () => {
    setFailure(null);
    setFindings(null);
    setNoteRefused(false);
    setSavedId(null);
    setRestored(false);
  };

  const startWith = (content: EditFormValues) => {
    form.reset(content);
    setGeneration((count) => count + 1);
  };

  const changeType = (next: EnabledQuestionType, variant?: ComplexVariant) => {
    clearNotices();
    const { stemMd, explanationMd, steps, level, unit, answerRules } = form.getValues();
    const kept = { stemMd, explanationMd, steps, level, unit, answerRules };
    startWith(blankQuestion(next, variant ?? values.variant, kept));
  };

  const setRows = <Name extends "statements" | "premises" | "responses">(
    name: Name,
    rows: NonNullable<EditFormValues[Name]>,
  ) => {
    form.setValue(name, rows as never, { shouldDirty: true });
    setFindings(null);
  };

  const statements = values.statements ?? [];
  const premises = values.premises ?? [];
  const responses = values.responses ?? [];
  const rowControls: { statements?: RowControls; matching?: RowControls } = {
    statements: {
      canAdd: statements.length < COMPLEX_EDIT_LIMITS.max,
      canRemove: statements.length > minStatements(values.variant ?? "true_false"),
      add: () => {
        setRows("statements", [...statements, blankStatement()]);
      },
      remove: (index) => {
        setRows(
          "statements",
          statements.filter((_, i) => i !== index),
        );
      },
    },
    matching: {
      canAdd: premises.length < MATCHING_LIMITS.maxPremises,
      canRemove: premises.length > MATCHING_LIMITS.minPremises,
      // A statement comes and goes with a response, so the spare ones stay as many.
      add: () => {
        const taken = new Set(premises.map((premise) => premise.response));
        setRows("responses", [...responses, { textMd: "" }]);
        const free = [...responses, null]
          .map((_, i) => responseLabel(i))
          .find((letter) => !taken.has(letter));
        setRows("premises", [...premises, { textMd: "", response: free ?? "A" }]);
      },
      remove: (index) => {
        // Its response goes too; the letters after it move up one.
        const gone = premises[index].response;
        setRows(
          "responses",
          responses.filter((_, i) => responseLabel(i) !== gone),
        );
        setRows(
          "premises",
          premises
            .filter((_, i) => i !== index)
            .map((premise) => ({
              ...premise,
              response:
                premise.response > gone
                  ? String.fromCharCode(premise.response.charCodeAt(0) - 1)
                  : premise.response,
            })),
        );
      },
    },
  };

  const save = async (withNote?: string) => {
    const content = form.getValues();
    let result: CreateOwnQuestionResult;
    try {
      result = await createOwnQuestionAction({
        questionId,
        ...about,
        content,
        ...(withNote === undefined ? {} : { note: withNote }),
      });
    } catch {
      result = { ok: false, reason: "generic" };
    }
    if (result.ok) {
      store("sessionStorage", DRAFT_KEY, null);
      store("localStorage", LAST_KEY, { grade: about.grade, topicId: about.topicId });
      clearNotices();
      setNote("");
      if (!again.current) {
        router.push(`/question-bank/${result.questionId}?saved=1`);
        // The button stays busy until the page changes.
        return true;
      }
      setSavedId(result.questionId);
      setQuestionId(crypto.randomUUID());
      startWith(blankQuestion(type, content.variant, { level: content.level }));
      window.scrollTo({ top: 0 });
      return false;
    }
    setSavedId(null);
    if (result.reason === "findings") setFindings(result.findings);
    else if (result.reason === "invalid_note") setNoteRefused(true);
    else if (result.reason === "topic") setTopicMissing(true);
    else if (result.reason === "invalid" || result.reason === "invalid_math") {
      const math = result.reason === "invalid_math";
      for (const path of result.fields) {
        form.setError(
          path === "steps" ? "root.steps" : (path as FieldPath<EditFormValues>),
          { type: "server", message: math ? "math" : "invalid" },
        );
      }
      setFailure(math ? "invalidMath" : "invalid");
    } else if (result.reason === "daily_limit") {
      setLimit(result.limit);
      setFailure("dailyLimit");
    } else setFailure(result.reason === "signed_out" ? "signedOut" : "generic");
    setRefusals((count) => count + 1);
    return false;
  };

  const submit = async (writeAnother: boolean, withNote?: string) => {
    if (sending.current) return;
    sending.current = true;
    again.current = writeAnother;
    setPending(true);
    setFailure(null);
    setSavedId(null);
    setTopicMissing(about.topicId === "");
    const outcome = { leaving: false };
    await form.handleSubmit(
      async () => {
        if (about.topicId === "") setRefusals((count) => count + 1);
        else outcome.leaving = await save(withNote);
      },
      () => {
        setFailure("invalid");
        setRefusals((count) => count + 1);
      },
    )();
    if (outcome.leaving) return;
    sending.current = false;
    setPending(false);
  };

  const id = (part: string) => `${base}-${part}`;
  const changeAbout = (next: Partial<About>) => {
    clearNotices();
    setTopicMissing(false);
    setAbout((current) => ({ ...current, ...next }));
  };

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-w-0 flex-col gap-6"
      onChange={(event) => {
        // Typing the note does not change the question the findings are about.
        if ((event.target as Element).getAttribute("name") !== "note") clearNotices();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      {savedId && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-accent/60 p-3 text-sm font-medium"
        >
          <span>{t("saved")}</span>
          <Link
            href={`/question-bank/${savedId}`}
            className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
          >
            {t("openSaved")}
          </Link>
        </p>
      )}
      {restored && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card p-3 text-sm"
        >
          <span>{tEdit("draftRestored")}</span>
          <button
            type="button"
            onClick={() => {
              clearNotices();
              setQuestionId(crypto.randomUUID());
              startWith(blankQuestion("multiple_choice"));
            }}
            className="min-h-11 font-semibold text-destructive hover:underline"
          >
            {tEdit("discardDraft")}
          </button>
        </p>
      )}

      <section aria-labelledby={id("about")} className={CARD}>
        <h2 id={id("about")} className="font-heading text-lg font-bold">
          {t("about")}
        </h2>
        <div className="grid min-w-0 gap-4 lg:grid-cols-[10rem_minmax(0,1fr)]">
          <Field id={id("grade")} label={t("grade")}>
            {(a11y) => (
              <Select
                id={id("grade")}
                value={GRADE_KEY[about.grade]}
                onValueChange={(next) => {
                  const grade = GRADES.find((g) => GRADE_KEY[g] === next);
                  if (grade) changeAbout({ grade, topicId: "" });
                }}
                options={grades.map((grade) => ({
                  value: GRADE_KEY[grade],
                  label: tPicker(`grades.${GRADE_KEY[grade]}`),
                }))}
                {...a11y}
              />
            )}
          </Field>
          <Field
            id={id("topic")}
            label={t("topic")}
            error={topicMissing ? t("errors.topic") : undefined}
          >
            {(a11y) => (
              <SearchableSelect
                key={about.grade}
                id={id("topic")}
                value={about.topicId}
                onValueChange={(topicId) => {
                  changeAbout({ topicId });
                }}
                options={[
                  { value: "", label: t("topicPlaceholder") },
                  ...topics
                    .filter((topic) => topic.grade === about.grade)
                    .map((topic) => ({
                      value: topic.id,
                      label: topic.title,
                      group: topic.element,
                    })),
                ]}
                {...a11y}
              />
            )}
          </Field>
        </div>
        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 font-heading text-sm font-semibold">{t("type")}</legend>
          <div className="grid min-w-0 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ENABLED_QUESTION_TYPES.map((value) => {
              const Icon = QUESTION_KIND_ICONS[value];
              return (
                <label
                  key={value}
                  className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-lg border border-input px-3 py-2 text-sm font-medium transition-colors duration-150 hover:bg-secondary has-checked:border-primary has-checked:bg-accent"
                >
                  <input
                    type="radio"
                    name={id("type")}
                    checked={type === value}
                    onChange={() => {
                      changeType(value);
                    }}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className="min-w-0 break-words">{tTypes(value)}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          {type === "complex_choice" && (
            <Field id={id("variant")} label={t("variant")}>
              {(a11y) => (
                <Select
                  id={id("variant")}
                  value={values.variant}
                  onValueChange={(next) => {
                    const variant = COMPLEX_VARIANTS.find((v) => v === next);
                    if (variant) changeType("complex_choice", variant);
                  }}
                  options={COMPLEX_VARIANTS.map((value) => ({
                    value,
                    label: tTypes(value),
                  }))}
                  {...a11y}
                />
              )}
            </Field>
          )}
          <Field id={id("difficulty")} label={t("difficulty")}>
            {(a11y) => (
              <Select
                id={id("difficulty")}
                value={about.difficulty}
                onValueChange={(next) => {
                  const difficulty = DIFFICULTIES.find((d) => d === next);
                  if (difficulty) changeAbout({ difficulty });
                }}
                options={DIFFICULTIES.map((value) => ({
                  value,
                  label: tReview(`difficulty.${value}`),
                }))}
                {...a11y}
              />
            )}
          </Field>
          <Field id={id("level")} label={t("level")}>
            {(a11y) => (
              <Controller
                control={control}
                name="level"
                render={({ field }) => (
                  <Select
                    id={id("level")}
                    value={field.value}
                    onValueChange={field.onChange}
                    onBlur={field.onBlur}
                    options={[
                      { value: "", label: tEdit("levelNone") },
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
        </div>
      </section>

      <section aria-labelledby={id("content")} className={CARD}>
        <div className="flex items-center gap-1">
          <h2 id={id("content")} className="font-heading text-lg font-bold">
            {t("content")}
          </h2>
          <HintTip label={t("content")}>{t("mathHelp")}</HintTip>
        </div>
        <QuestionFields
          key={`${type}-${values.variant ?? ""}-${String(generation)}`}
          form={form}
          rows={values}
          rule={{ from: "default", rules: answerDefaults }}
          own
          rowControls={rowControls}
          onStepsChange={clearNotices}
        />
      </section>

      {findings && (
        <FindingsBox
          findings={findings}
          note={note}
          noteRefused={noteRefused}
          pending={pending}
          onNote={(next) => {
            setNote(next);
            setNoteRefused(false);
          }}
          onSave={() => {
            void submit(again.current, note);
          }}
        />
      )}
      {failure && (
        <p
          role="alert"
          className="rounded-lg border border-destructive bg-card p-3 text-sm font-medium text-destructive"
        >
          {failure === "dailyLimit"
            ? t("errors.dailyLimit", { limit: String(limit) })
            : failure === "invalid" || failure === "invalidMath"
              ? tEdit(`errors.${failure}`)
              : t(`errors.${failure}`)}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            void submit(true);
          }}
          className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
        >
          {t("saveAndNew")}
        </button>
        <SubmitButton
          pending={pending}
          label={t("save")}
          pendingLabel={t("saving")}
          className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
        />
      </div>

      <Modal
        open={leave.href !== null}
        onOpenChange={(open) => {
          if (!open) leave.stay();
        }}
        title={t("leaveTitle")}
        footer={
          <>
            <button
              type="button"
              onClick={leave.stay}
              className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
            >
              {t("stay")}
            </button>
            <button
              type="button"
              onClick={() => {
                if (leave.href !== null) router.push(leave.href);
                leave.stay();
              }}
              className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
            >
              {t("leave")}
            </button>
          </>
        }
      >
        <p className="text-sm">{t("leaveBody")}</p>
      </Modal>
    </form>
  );
}
