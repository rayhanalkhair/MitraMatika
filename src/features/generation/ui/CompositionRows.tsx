"use client";

import { Menu } from "@base-ui/react/menu";
import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";
import { Minus, Plus, X } from "lucide-react";
import {
  compositionKindOf,
  COMPOSITION_KINDS,
  MAX_SET_SIZE,
  MIN_SET_SIZE,
  type CompositionKind,
} from "@/lib/question-types";
import { destructiveTextClass } from "@/components/ui/destructive";
import { SearchableSelect } from "@/components/ui/combobox";
import { QUESTION_KIND_ICONS } from "@/components/ui/question-kind-icons";
import { cn } from "@/lib/utils";
import { StepCard } from "./StepCard";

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
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-card px-4 text-sm font-semibold transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-popup-open:bg-secondary";

const menuItemClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-highlighted:bg-secondary data-disabled:cursor-not-allowed data-disabled:opacity-50";

// The kinds listed before the teacher adds another one.
const COMMON_KINDS: readonly CompositionKind[] = [
  "multiple_choice",
  "short_answer",
  "essay",
];

const stepClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-input bg-card transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

function Stepper({
  label,
  countKey,
  count,
  canDecrease,
  canIncrease,
  onChange,
}: {
  label: string;
  // Finds this count again, to focus it once its row is added.
  countKey: string;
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
        tabIndex={-1}
        data-count={countKey}
        className="min-w-10 rounded-md text-center font-heading text-lg font-bold tabular-nums focus-visible:ring-2 focus-visible:ring-ring"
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
 * The "Jumlah soal" card: its head with the total, what is left of today's limit and a menu that
 * adds the other kinds; then a row with a stepper per kind shown and one per stimulus set. The
 * total is the sum of the rows and the sets (1 to 20) and may not pass the remainder.
 */
export function CompositionRows({
  rows,
  counts,
  onChange,
  quota,
  sets = [],
  onSetsChange,
  children,
}: {
  rows: readonly CompositionRow[];
  counts: Readonly<Record<string, number | undefined>>;
  onChange: (type: CompositionKind, count: number) => void;
  quota: DailyQuota | null;
  sets?: readonly StimulusSetRow[];
  onSetsChange?: (sets: StimulusSetRow[]) => void;
  // Shown at the end of the card.
  children?: ReactNode;
}) {
  const t = useTranslations("generate");
  const total =
    rows.reduce((sum, row) => sum + (counts[row.type] ?? 0), 0) +
    sets.reduce((sum, set) => sum + set.count, 0);
  const ceiling = Math.min(MAX_REQUEST_TOTAL, quota?.remaining ?? MAX_REQUEST_TOTAL);
  const noneLeft = quota !== null && quota.remaining <= 0;
  const over = quota !== null && !noneLeft && total > quota.remaining;
  const [shown, setShown] = useState(
    () =>
      new Set(
        rows
          .map((row) => row.type)
          .filter((type) => COMMON_KINDS.includes(type) || (counts[type] ?? 0) > 0),
      ),
  );
  const addable = rows.filter((row) => !shown.has(row.type));
  const root = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // The row just added from the menu: its count takes the focus when the menu closes.
  const added = useRef<string | null>(null);
  const addedCount = () => {
    const key = added.current;
    added.current = null;
    return key
      ? (root.current?.querySelector<HTMLElement>(`[data-count="${key}"]`) ?? true)
      : true;
  };
  const addKind = (type: CompositionKind) => {
    added.current = type;
    setShown((current) => new Set(current).add(type));
    onChange(type, 1);
  };
  const removeKind = (type: CompositionKind) => {
    setShown((current) => new Set([...current].filter((kind) => kind !== type)));
    onChange(type, 0);
    addRef.current?.focus();
  };
  const addSet = () => {
    const id = Math.max(0, ...sets.map((set) => set.id)) + 1;
    added.current = `set-${String(id)}`;
    onSetsChange?.([...sets, { id, kind: "multiple_choice", count: MIN_SET_SIZE }]);
  };
  const changeSet = (id: number, patch: Partial<StimulusSetRow>) => {
    onSetsChange?.(
      sets.map((set) => {
        if (set.id !== id) return set;
        const next = { ...set, ...patch };
        return { ...next, count: Math.min(next.count, maxOfKind(next.kind)) };
      }),
    );
  };

  const SetIcon = QUESTION_KIND_ICONS.stimulus_set;
  const head = (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <p className="text-sm font-medium">{t("composition.total", { total })}</p>
      {quota && (
        <p className="text-sm text-muted-foreground">
          {t("composition.remainder", {
            remaining: Math.max(0, quota.remaining),
            limit: quota.limit,
          })}
        </p>
      )}
      {(addable.length > 0 || onSetsChange) && (
        <Menu.Root>
          <Menu.Trigger ref={addRef} type="button" className={addClass}>
            <Plus aria-hidden="true" className="size-4" />
            {t("composition.addType")}
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner align="end" sideOffset={4} className="z-50">
              <Menu.Popup
                finalFocus={addedCount}
                className="motion-pop flex min-w-56 flex-col rounded-lg border bg-card p-1 shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                {addable.map((row) => {
                  const Icon = QUESTION_KIND_ICONS[row.type];
                  return (
                    <Menu.Item
                      key={row.type}
                      disabled={total >= ceiling}
                      onClick={() => {
                        addKind(row.type);
                      }}
                      className={menuItemClass}
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      {t(`types.${row.type}`)}
                    </Menu.Item>
                  );
                })}
                {onSetsChange && (
                  <Menu.Item
                    disabled={total + MIN_SET_SIZE > ceiling}
                    onClick={addSet}
                    className={menuItemClass}
                  >
                    <SetIcon aria-hidden="true" className="size-4 shrink-0" />
                    {t("sets.item")}
                  </Menu.Item>
                )}
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
      )}
    </div>
  );

  return (
    <StepCard title={t("steps.count")} actions={head}>
      <div ref={root} className="flex flex-col gap-3">
        <ul className="flex flex-col gap-2">
          {rows
            .filter((row) => shown.has(row.type))
            .map((row) => {
              const label = t(`types.${row.type}`);
              const count = counts[row.type] ?? 0;
              const Icon = QUESTION_KIND_ICONS[row.type];
              return (
                <li key={row.type}>
                  <div
                    role="group"
                    aria-label={label}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2 pl-4"
                  >
                    <span className="flex min-w-0 flex-1 basis-36 items-center gap-2 font-medium">
                      <Icon
                        aria-hidden="true"
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      {label}
                    </span>
                    <div className="ml-auto flex items-center gap-2">
                      <Stepper
                        label={label}
                        countKey={row.type}
                        count={count}
                        canDecrease={count > 0}
                        canIncrease={total < ceiling}
                        onChange={(next) => {
                          onChange(row.type, next);
                        }}
                      />
                      {row.type === "multiple_choice" ? (
                        // Keeps its stepper in line with the removable rows.
                        <span aria-hidden="true" className="size-11" />
                      ) : (
                        <button
                          type="button"
                          className={cn(stepClass, destructiveTextClass)}
                          aria-label={t("composition.remove", { type: label })}
                          onClick={() => {
                            removeKind(row.type);
                          }}
                        >
                          <X aria-hidden="true" className="size-5" />
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
        </ul>
        {shown.has("hitungan") && (
          <p className="text-sm text-muted-foreground">{t("composition.hitunganHint")}</p>
        )}
        {onSetsChange && sets.length > 0 && (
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
                      <span className="flex items-center gap-2 font-medium">
                        <SetIcon
                          aria-hidden="true"
                          className="size-4 shrink-0 text-muted-foreground"
                        />
                        {label}
                      </span>
                      <button
                        type="button"
                        className={cn(stepClass, destructiveTextClass)}
                        aria-label={t("sets.remove", { number })}
                        onClick={() => {
                          onSetsChange(sets.filter((other) => other.id !== set.id));
                          addRef.current?.focus();
                        }}
                      >
                        <X aria-hidden="true" className="size-5" />
                      </button>
                    </div>
                    <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <SearchableSelect
                        aria-label={t("sets.kind", { number })}
                        value={set.kind}
                        onValueChange={(value) => {
                          const kind = COMPOSITION_KINDS.find(
                            (candidate) => candidate === value,
                          );
                          if (kind) changeSet(set.id, { kind });
                        }}
                        options={COMPOSITION_KINDS.map((kind) => ({
                          value: kind,
                          label: t(`types.${kind}`),
                        }))}
                        className="w-full min-w-0 sm:w-auto sm:flex-1"
                      />
                      <Stepper
                        label={label}
                        countKey={`set-${String(set.id)}`}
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
        {sets.length > 0 && (
          <p className="text-sm text-muted-foreground">{t("sets.hint")}</p>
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
      {children}
    </StepCard>
  );
}
