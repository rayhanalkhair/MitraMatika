"use client";

import { useTranslations } from "next-intl";
import { useFormContext } from "react-hook-form";
import { ANSWER_ROWS } from "@/lib/question-types";
import {
  DIFFICULTIES,
  type GenerationFormValues,
} from "@/features/generation/schema/request-input";
import { choiceClass } from "./choice-class";
import {
  CompositionRows,
  type CompositionKind,
  type CompositionRow,
  type DailyQuota,
  type StimulusSetRow,
} from "./CompositionRows";
import { LevelPicker } from "./LevelPicker";
import { StepCard } from "./StepCard";

export const postedSet = (set: StimulusSetRow) => `${set.kind}:${String(set.count)}`;

/** Step 2: how many questions of which kind, how hard and at which thinking level. */
export function QuestionsStep({
  rows,
  counts,
  onCountChange,
  sets,
  onSetsChange,
  total,
  quota,
  pictures,
  countError,
  difficultyError,
}: {
  rows: readonly CompositionRow[];
  counts: Readonly<Record<string, number | undefined>>;
  onCountChange: (type: CompositionKind, count: number) => void;
  sets: StimulusSetRow[];
  onSetsChange: (sets: StimulusSetRow[]) => void;
  total: number;
  quota: DailyQuota | null;
  pictures: boolean;
  countError: string | undefined;
  difficultyError: string | undefined;
}) {
  const t = useTranslations("generate");
  const { register, formState } = useFormContext<GenerationFormValues>();
  const initial = formState.defaultValues;
  return (
    <>
      <StepCard title={t("steps.count")}>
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
            <input key={set.id} type="hidden" name="sets" value={postedSet(set)} />
          ))}
          <CompositionRows
            sets={sets}
            onSetsChange={onSetsChange}
            rows={rows}
            counts={counts}
            onChange={onCountChange}
            quota={quota}
          />
          <p className="text-sm text-muted-foreground">{t("composition.hitunganHint")}</p>
          {countError && (
            <p id="error-count" role="alert" className="text-sm text-destructive">
              {countError}
            </p>
          )}
        </fieldset>
      </StepCard>

      <StepCard title={t("steps.difficulty")}>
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

      <StepCard title={t("steps.level")}>
        <LevelPicker pictures={pictures} />
      </StepCard>
    </>
  );
}
