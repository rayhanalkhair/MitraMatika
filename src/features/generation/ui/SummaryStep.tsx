"use client";

import { Pencil } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { FormError } from "@/components/forms/FormError";
import { QUESTION_KIND_ICONS } from "@/components/ui/question-kind-icons";
import type { GenerationFormState } from "@/features/generation/schema/form-state";
import {
  FIGURE_MODES,
  GENERATION_STYLES,
  LEVEL_PRESETS,
  levelMixOf,
  PICTURE_MODES,
} from "@/features/generation/schema/quality";
import {
  DIFFICULTIES,
  type GenerationFormValues,
} from "@/features/generation/schema/request-input";
import { levelSlots } from "@/features/generation/service/level-slots";
import type { GenerationMaterial } from "@/features/generation/service/material-selection";
import { DEFAULT_GRADE, GRADE_KEY, parseGrade } from "@/lib/grades";
import { ANSWER_ROWS, COMPOSITION_KINDS } from "@/lib/question-types";
import { cn } from "@/lib/utils";
import type { DailyQuota } from "./CompositionRows";

export interface TopicName {
  stableKey: string;
  title: string;
  element: { name: string };
}

function Section({
  title,
  editLabel,
  onEdit,
  children,
}: {
  title: string;
  editLabel: string;
  onEdit: (() => void) | undefined;
  children: ReactNode;
}) {
  const t = useTranslations("generate.summary");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h3 className="font-heading text-base font-bold">{title}</h3>
        {onEdit && (
          <button
            type="button"
            aria-label={editLabel}
            onClick={onEdit}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-input bg-card px-4 text-sm font-semibold transition-colors duration-150 hover:bg-secondary"
          >
            <Pencil aria-hidden="true" className="size-4" />
            {t("edit")}
          </button>
        )}
      </div>
      <dl className="flex flex-col gap-1">{children}</dl>
    </div>
  );
}

function Line({
  term,
  kind,
  children,
}: {
  term: string;
  // A line about one kind of question carries its icon.
  kind?: keyof typeof QUESTION_KIND_ICONS;
  children: ReactNode;
}) {
  const Icon = kind && QUESTION_KIND_ICONS[kind];
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-border py-1.5 text-sm last:border-b-0">
      <dt className="flex items-center gap-1.5 text-muted-foreground">
        {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
        {term}
      </dt>
      <dd className="ml-auto min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}

/**
 * Every choice of the request as it stands, read from the form. With `onEdit` each section can be
 * reopened.
 */
export function RequestSummary({
  topics,
  materials = [],
  quota,
  pictures,
  onEdit,
}: {
  topics: readonly TopicName[];
  materials?: GenerationMaterial[] | undefined;
  quota: DailyQuota | null;
  // Whether decorative pictures are offered at all.
  pictures: boolean;
  onEdit?: (step: "topic" | "questions") => void;
}) {
  const t = useTranslations("generate");
  const tSummary = useTranslations("generate.summary");
  const tGrade = useTranslations("buatSoal.grades");
  const { control } = useFormContext<GenerationFormValues>();
  // Nothing here is a field of its own: read the whole form.
  const values = useWatch({ control }) as GenerationFormValues;

  const topic = topics.find((candidate) => candidate.stableKey === values.topic);
  const fromMaterial = values.source === "material";
  const material = materials.find((candidate) => candidate.id === values.materialId);
  const used = () => {
    if (values.materialScope === "pages") {
      return `${t("source.scopes.pages")}: ${values.pages}`;
    }
    if (values.materialScope === "sections") {
      const chapters = material?.sections
        .filter((section) => values.sectionIds.includes(section.id))
        .map((section) => section.title);
      return `${t("source.scopes.sections")}: ${chapters?.join("; ") ?? ""}`;
    }
    return t("source.scopes.all");
  };
  const source = !fromMaterial
    ? t("source.topic")
    : material
      ? `${material.title} · ${used()}`
      : t("source.material");

  const total = Number(values.count);
  const countValue = (count: number) => tSummary("countValue", { count });
  const others = ANSWER_ROWS.map((row) => ({
    kind: row.kind,
    count: Number(values[row.key]),
  }));
  const sets = (values.sets ?? []).map((posted) => {
    const [name, count] = posted.split(":");
    return {
      kind: COMPOSITION_KINDS.find((candidate) => candidate === name),
      count: Number(count),
    };
  });
  const multipleChoice =
    total - [...others, ...sets].reduce((sum, row) => sum + row.count, 0);
  const rows = [{ kind: "multiple_choice" as const, count: multipleChoice }, ...others];

  const difficulty = DIFFICULTIES.find((value) => value === values.difficulty);
  const level = LEVEL_PRESETS.find((value) => value === values.level) ?? "mix";
  const slots = levelSlots(levelMixOf(level), total);
  const of = (name: string) => slots.filter((slot) => slot === name).length;
  const style = GENERATION_STYLES.find((value) => value === values.style);
  const figures = FIGURE_MODES.find((value) => value === values.figures);
  const picture = PICTURE_MODES.find((value) => value === values.pictures);
  const missing = tSummary("none");

  return (
    // On its own step the sections sit side by side on a wide screen; the panel is one column.
    <div
      className={cn(
        "flex flex-col gap-4",
        onEdit && "xl:grid xl:grid-cols-2 xl:items-start xl:gap-x-10",
      )}
    >
      <Section
        title={tSummary("topicSection")}
        editLabel={tSummary("editTopic")}
        onEdit={
          onEdit &&
          (() => {
            onEdit("topic");
          })
        }
      >
        <Line term={tSummary("grade")}>
          {tGrade(GRADE_KEY[parseGrade(values.grade) ?? DEFAULT_GRADE])}
        </Line>
        <Line term={t("source.legend")}>{source}</Line>
        <Line term={tSummary("element")}>{topic?.element.name ?? missing}</Line>
        <Line term={tSummary("topic")}>{topic?.title ?? missing}</Line>
      </Section>
      <Section
        title={tSummary("questionSection")}
        editLabel={tSummary("editQuestions")}
        onEdit={
          onEdit &&
          (() => {
            onEdit("questions");
          })
        }
      >
        {rows
          .filter((row) => row.count > 0)
          .map((row) => (
            <Line key={row.kind} term={t(`types.${row.kind}`)} kind={row.kind}>
              {countValue(row.count)}
            </Line>
          ))}
        {sets.map((set, index) => (
          <Line
            key={index}
            term={t("sets.name", { number: String(index + 1) })}
            kind="stimulus_set"
          >
            {set.kind && `${t(`types.${set.kind}`)}, ${countValue(set.count)}`}
          </Line>
        ))}
        <Line term={tSummary("count")}>{countValue(total)}</Line>
        <Line term={t("difficultyLegend")}>
          {difficulty ? t(`difficulties.${difficulty}`) : missing}
        </Line>
        <Line term={t("levelLegend")}>
          {level === "mix"
            ? t("levelPlan", { lots: of("lots"), mots: of("mots"), hots: of("hots") })
            : t(`levels.${level}`)}
        </Line>
        <Line term={t("styleLegend")}>{style ? t(`styles.${style}`) : missing}</Line>
        <Line term={t("figuresLegend")}>
          {fromMaterial
            ? tSummary("notFromMaterial")
            : figures && t(`figureModes.${figures}`)}
        </Line>
        {pictures && (
          <Line term={t("picturesLegend")}>
            {fromMaterial
              ? tSummary("notFromMaterial")
              : t(`pictureModes.${picture ?? "off"}`)}
          </Line>
        )}
      </Section>
      {quota && (
        <p className="col-span-full text-sm font-medium">
          {tSummary("remainderAfter", {
            remaining: Math.max(0, quota.remaining - total),
            limit: quota.limit,
          })}
        </p>
      )}
    </div>
  );
}

const noticeClass =
  "rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground";

/** What the server said about the whole request, shown beside the submit. */
export function RequestNotices({ state }: { state: GenerationFormState }) {
  const t = useTranslations("generate");
  const format = useFormatter();
  return (
    <>
      <FormError message={state.error ? t(`formErrors.${state.error}`) : undefined} />
      {state.activeRequestId && (
        <p role="status" className={noticeClass}>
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
        <p role="alert" className={noticeClass}>
          {t("dailyLimit", {
            ...state.dailyLimit,
            time: format.dateTime(new Date(state.dailyLimit.resetsAt), {
              dateStyle: "long",
              timeStyle: "short",
            }),
          })}
        </p>
      )}
    </>
  );
}
