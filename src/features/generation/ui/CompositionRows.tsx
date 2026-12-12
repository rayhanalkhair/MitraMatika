"use client";

import { useTranslations } from "next-intl";
import { Minus, Plus } from "lucide-react";
import type { AnswerRowKind } from "@/lib/question-types";

/** The most questions one request holds (D-050). */
export const MAX_REQUEST_TOTAL = 20;

/** What a row counts: multiple choice, or one of the other rows (a type or a variant of one). */
export type CompositionKind = "multiple_choice" | AnswerRowKind;

export interface CompositionRow {
  type: CompositionKind;
}

/** What the teacher may still ask for today; null when it could not be read. */
export interface DailyQuota {
  limit: number;
  remaining: number;
}

const stepClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-input bg-card transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * The composition of a request: one row per enabled type with a stepper, then the total and what is
 * left of today's limit. The total is the sum of the rows (1 to 20) and may not pass the remainder.
 */
export function CompositionRows({
  rows,
  counts,
  onChange,
  quota,
}: {
  rows: readonly CompositionRow[];
  counts: Readonly<Record<string, number | undefined>>;
  onChange: (type: CompositionKind, count: number) => void;
  quota: DailyQuota | null;
}) {
  const t = useTranslations("generate");
  const total = rows.reduce((sum, row) => sum + (counts[row.type] ?? 0), 0);
  const ceiling = Math.min(MAX_REQUEST_TOTAL, quota?.remaining ?? MAX_REQUEST_TOTAL);
  const noneLeft = quota !== null && quota.remaining <= 0;
  const over = quota !== null && !noneLeft && total > quota.remaining;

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
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className={stepClass}
                    aria-label={t("composition.decrease", { type: label })}
                    disabled={count <= 0}
                    onClick={() => {
                      onChange(row.type, count - 1);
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
                    disabled={total >= ceiling}
                    onClick={() => {
                      onChange(row.type, count + 1);
                    }}
                  >
                    <Plus aria-hidden="true" className="size-5" />
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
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
