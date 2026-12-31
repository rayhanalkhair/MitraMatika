// What Select and SearchableSelect share: the option shape and the look of the trigger and popup.
import type { AriaAttributes } from "react";
import { inputClass } from "@/components/forms/field-styles";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
  /** Options with a group are listed under its name. */
  group?: string;
}

export interface SelectProps {
  options: readonly SelectOption[];
  id?: string;
  /** The name the chosen value is posted under. */
  name?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  /** Added to the trigger's classes, to override its size or width. */
  className?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}

export const triggerClass = (className?: string) =>
  cn(
    inputClass,
    "flex cursor-pointer items-center justify-between gap-2 py-2 text-left disabled:cursor-not-allowed disabled:opacity-60",
    className,
  );

export const popupClass =
  "motion-pop w-[var(--anchor-width)] max-w-[var(--available-width)] min-w-[min(12rem,var(--available-width))] rounded-lg border border-border bg-popover text-popover-foreground shadow-lg";

export const listClass =
  "max-h-[min(23rem,var(--available-height))] overflow-y-auto overscroll-contain p-1";

export const itemClass =
  "grid min-h-11 cursor-pointer grid-cols-[1rem_1fr] items-center gap-2 rounded-md px-2 py-2 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-selected:font-semibold";

export const itemTextClass = "col-start-2 min-w-0 break-words";

export const groupLabelClass =
  "px-2 pt-2 pb-1 font-heading text-xs font-semibold text-muted-foreground";

/** The options in their groups, in the order each group first appears. */
export function groupsOf(options: readonly SelectOption[]) {
  const groups = new Map<string, SelectOption[]>();
  for (const option of options) {
    const key = option.group ?? "";
    groups.set(key, [...(groups.get(key) ?? []), option]);
  }
  return [...groups].map(([label, items]) => ({ label, items }));
}
