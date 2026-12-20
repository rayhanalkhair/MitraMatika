"use client";

import { useTranslations } from "next-intl";
import { Layers, Minus, Plus, X } from "lucide-react";
import { inputClass } from "@/components/forms/field-styles";
import {
  compositionKindOf,
  COMPOSITION_KINDS,
  MAX_SET_SIZE,
  MIN_SET_SIZE,
  type CompositionKind,
} from "@/lib/question-types";
import { destructiveTextClass } from "@/components/ui/destructive";
import { cn } from "@/lib/utils";

/** The most questions one request holds (D-050). */
export const MAX_REQUEST_TOTAL = 20;

export type { CompositionKind };

/** One stimulus with its questions, all of one kind. `id` only keeps the rows apart. */
export interface StimulusSetRow {
  id: number;
  kind: CompositionKind;
  count: number;
}

const maxOfKind = (kind: CompositionKind) =>
  MAX_SET_SIZE[compositionKindOf(kind)?.type ?? "multiple_choice"];

export interface CompositionRow {
  type: CompositionKind;
}

/** What the teacher may still ask for today; null when it could not be read. */
export interface DailyQuota {
  limit: number;
  remaining: number;
}

const addClass =
  "inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-dashed border-input bg-card px-4 text-sm font-semibold transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

const stepClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-input bg-card transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function Stepper({
  label,
  count,
  canDecrease,
  canIncrease,
  onChange,
}: {
  label: string;
  count: number;
  canDecrease: boolean;
  canIncrease: boolean;
  onChange: (count: number) => void;
}) {
  const t = useTranslations("generate");
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={stepClass}
        aria-label={t("composition.decrease", { type: label })}
        disabled={!canDecrease}
        onClick={() => {
          onChange(count - 1);
        }}
      >
        <Minus aria-hidden="true" className="size-5" />
      </button>
      <span
        aria-live="polite"
        className="min-w-10 text-center font-heading text-lg font-bold tabular-nums"
      >
        {count}
      </span>
      <button
        type="button"
        className={stepClass}
        aria-label={t("composition.increase", { type: label })}
        disabled={!canIncrease}
        onClick={() => {
          onChange(count + 1);
        }}
      >
        <Plus aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}

/**
 * The composition of a request: one row per enabled type with a stepper, one per stimulus set, then
 * the total and what is left of today's limit. The total is the sum of the rows and the sets (1 to
 * 20) and may not pass the remainder.
 */
export function CompositionRows({
  rows,
  counts,
  onChange,
  quota,
  sets = [],
  onSetsChange,
}: {
  rows: readonly CompositionRow[];
  counts: Readonly<Record<string, number | undefined>>;
  onChange: (type: CompositionKind, count: number) => void;
  quota: DailyQuota | null;
  sets?: readonly StimulusSetRow[];
  onSetsChange?: (sets: StimulusSetRow[]) => void;
}) {
  const t = useTranslations("generate");
  const total =
    rows.reduce((sum, row) => sum + (counts[row.type] ?? 0), 0) +
    sets.reduce((sum, set) => sum + set.count, 0);
  const ceiling = Math.min(MAX_REQUEST_TOTAL, quota?.remaining ?? MAX_REQUEST_TOTAL);
  const noneLeft = quota !== null && quota.remaining <= 0;
  const over = quota !== null && !noneLeft && total > quota.remaining;
  const changeSet = (id: number, patch: Partial<StimulusSetRow>) => {
    onSetsChange?.(
      sets.map((set) => {
        if (set.id !== id) return set;
        const next = { ...set, ...patch };
        return { ...next, count: Math.min(next.count, maxOfKind(next.kind)) };
      }),
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {rows.map((row) => {
          const label = t(`types.${row.type}`);
          const count = counts[row.type] ?? 0;
          return (
            <li key={row.type}>
              <div
                role="group"
                aria-label={label}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-2 pl-4"
              >
                <span className="font-medium">{label}</span>
                <Stepper
                  label={label}
                  count={count}
                  canDecrease={count > 0}
                  canIncrease={total < ceiling}
                  onChange={(next) => {
                    onChange(row.type, next);
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {onSetsChange && (
        <>
          {sets.length > 0 && (
            <ul className="flex flex-col gap-2">
              {sets.map((set, index) => {
                const number = String(index + 1);
                const label = t("sets.name", { number });
                return (
                  <li key={set.id}>
                    <div
                      role="group"
                      aria-label={label}
                      className="flex flex-col gap-2 rounded-lg border border-primary/30 bg-accent/30 p-2"
                    >
                      <div className="flex items-center justify-between gap-2 pl-2">
                        <span className="font-medium">{label}</span>
                        <button
                          type="button"
                          className={cn(stepClass, destructiveTextClass)}
                          aria-label={t("sets.remove", { number })}
                          onClick={() => {
                            onSetsChange(sets.filter((other) => other.id !== set.id));
                          }}
                        >
                          <X aria-hidden="true" className="size-5" />
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label={t("sets.kind", { number })}
                          value={set.kind}
                          onChange={(event) => {
                            const kind = COMPOSITION_KINDS.find(
                              (candidate) => candidate === event.target.value,
                            );
                            if (kind) changeSet(set.id, { kind });
                          }}
                          className={`${inputClass} w-auto min-w-0 flex-1`}
                        >
                          {COMPOSITION_KINDS.map((kind) => (
                            <option key={kind} value={kind}>
                              {t(`types.${kind}`)}
                            </option>
                          ))}
                        </select>
                        <Stepper
                          label={label}
                          count={set.count}
                          canDecrease={set.count > MIN_SET_SIZE}
                          canIncrease={set.count < maxOfKind(set.kind) && total < ceiling}
                          onChange={(count) => {
                            changeSet(set.id, { count });
                          }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            className={addClass}
            disabled={total + MIN_SET_SIZE > ceiling}
            onClick={() => {
              const id = Math.max(0, ...sets.map((set) => set.id)) + 1;
              onSetsChange([
                ...sets,
                { id, kind: "multiple_choice", count: MIN_SET_SIZE },
              ]);
            }}
          >
            <Layers aria-hidden="true" className="size-4" />
            {t("sets.add")}
          </button>
          {sets.length > 0 && (
            <p className="text-sm text-muted-foreground">{t("sets.hint")}</p>
          )}
        </>
      )}
      <p className="text-sm font-medium">{t("composition.total", { total })}</p>
      {quota && (
        <p className="text-sm text-muted-foreground">
          {t("composition.remainder", {
            remaining: Math.max(0, quota.remaining),
            limit: quota.limit,
          })}
        </p>
      )}
      {noneLeft && (
        <p role="alert" className="text-sm text-destructive">
          {t("composition.noneLeft")}
        </p>
      )}
      {over && (
        <p role="alert" className="text-sm text-destructive">
          {t("composition.overRemainder", { remaining: quota.remaining })}
        </p>
      )}
    </div>
  );
}
