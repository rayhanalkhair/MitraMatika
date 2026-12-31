"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type AriaAttributes,
  type KeyboardEvent,
  type Ref,
} from "react";
import { inputClass } from "@/components/forms/field-styles";
import { DEFAULT_TIMEZONE } from "@/lib/timezone-shared";
import { cn } from "@/lib/utils";
import {
  addDays,
  addMonths,
  dayOf,
  isoOf,
  toDisplayDate,
  toIsoDate,
  weekdayOf,
} from "./date-text";

export interface DatePickerProps {
  id?: string;
  /** The name the date is posted under, as `yyyy-mm-dd`. */
  name?: string;
  value?: string;
  defaultValue?: string;
  /** Gets `yyyy-mm-dd`, "" when empty, or the typed text when it is not a date. */
  onValueChange?: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  ref?: Ref<HTMLInputElement>;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: AriaAttributes["aria-invalid"];
}

const NAV_CLASS =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";
const FOOT_CLASS =
  "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * A date field in the app's own look, in place of a native date input: typed and shown as
 * dd/mm/yyyy, with a calendar. A hidden input carries `name`, so a plain form posts the value.
 * Without a `value` it also says that typed text is not a date, and holds its form back; with one,
 * the errors are the caller's.
 */
export function DatePicker(props: DatePickerProps) {
  // A new default (another URL, say) starts the field again, as in Select.
  return <PickerField key={props.defaultValue} {...props} />;
}

function PickerField({
  name,
  value,
  defaultValue,
  onValueChange,
  onBlur,
  disabled,
  className,
  ref,
  ...input
}: DatePickerProps) {
  const t = useTranslations("common.date");
  const [own, setOwn] = useState(defaultValue ?? "");
  // What is being typed, shown as it is until the field is left.
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const cursorRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = useId();
  const current = value ?? own;
  const wrong = value === undefined && current !== "" && !dayOf(current);
  // Said once the field has been left or its form sent, not while the date is being typed.
  const [judged, setJudged] = useState(false);
  const said = wrong && judged;
  const problem = wrong ? t("invalid") : "";

  useEffect(() => {
    inputRef.current?.setCustomValidity(problem);
  }, [problem]);

  const commit = (next: string) => {
    setOwn(next);
    onValueChange?.(next);
  };
  const choose = (next: string) => {
    setDraft(null);
    commit(next);
    setOpen(false);
  };

  return (
    <div className="min-w-0">
      <div className="relative">
        <input
          {...input}
          // Only a form that holds the value itself passes a ref, and it needs no validity set.
          ref={ref ?? inputRef}
          type="text"
          value={draft ?? toDisplayDate(current)}
          placeholder={t("format")}
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          onChange={(event) => {
            setDraft(event.target.value);
            setJudged(false);
            commit(toIsoDate(event.target.value));
          }}
          onBlur={() => {
            setDraft(null);
            setJudged(true);
            onBlur?.();
          }}
          // The field says it itself, in place of the browser's bubble.
          onInvalid={(event) => {
            event.preventDefault();
            setJudged(true);
            const field = event.currentTarget;
            if (field.form?.querySelector(":invalid") === field) field.focus();
          }}
          aria-invalid={said || input["aria-invalid"]}
          aria-describedby={said ? errorId : input["aria-describedby"]}
          className={cn(inputClass, "disabled:opacity-60", className, "pr-12")}
        />
        <input type="hidden" name={name} value={current} />
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger
            aria-label={t("pick")}
            disabled={disabled}
            className={cn(
              NAV_CLASS,
              "absolute top-1/2 right-0.5 -translate-y-1/2 text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60",
            )}
          >
            <CalendarDays aria-hidden="true" className="size-4" />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner
              sideOffset={4}
              align="end"
              collisionPadding={8}
              className="z-50"
            >
              <Popover.Popup
                aria-label={t("pick")}
                initialFocus={cursorRef}
                className="motion-pop rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-lg"
              >
                <Calendar chosen={current} cursorRef={cursorRef} onChoose={choose} />
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      </div>
      {said && (
        <p id={errorId} role="alert" className="mt-1 text-sm text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}

function Calendar({
  chosen,
  cursorRef,
  onChoose,
}: {
  chosen: string;
  cursorRef: Ref<HTMLButtonElement>;
  onChoose: (iso: string) => void;
}) {
  const t = useTranslations("common.date");
  const locale = useLocale();
  const timeZone = useTimeZone() ?? DEFAULT_TIMEZONE;
  const headingId = useId();
  const gridRef = useRef<HTMLTableElement>(null);
  const followCursor = useRef(false);
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [cursor, setCursor] = useState(() => (dayOf(chosen) ? chosen : today));

  useEffect(() => {
    if (!followCursor.current) return;
    followCursor.current = false;
    gridRef.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus();
  }, [cursor]);

  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(
      new Date(`${iso}T12:00:00Z`),
    );
  const first = `${cursor.slice(0, 7)}-01`;
  const start = addDays(first, -weekdayOf(first));
  const days: string[] = [];
  for (let day = start; day < addMonths(first, 1) || days.length % 7 !== 0;) {
    days.push(day);
    day = addDays(day, 1);
  }
  const weeks = Array.from({ length: days.length / 7 }, (_, i) =>
    days.slice(i * 7, i * 7 + 7),
  );

  function onKeyDown(event: KeyboardEvent) {
    const step = event.shiftKey ? 12 : 1;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekdayOf(cursor)),
      End: () => addDays(cursor, 6 - weekdayOf(cursor)),
      PageUp: () => addMonths(cursor, -step),
      PageDown: () => addMonths(cursor, step),
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    followCursor.current = true;
    setCursor(moves[event.key]());
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={t("previous")}
          onClick={() => {
            setCursor(addMonths(cursor, -1));
          }}
          className={NAV_CLASS}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
        <p
          id={headingId}
          aria-live="polite"
          className="font-heading text-sm font-bold capitalize"
        >
          {format(first, { month: "long", year: "numeric" })}
        </p>
        <button
          type="button"
          aria-label={t("next")}
          onClick={() => {
            setCursor(addMonths(cursor, 1));
          }}
          className={NAV_CLASS}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      </div>
      <table
        ref={gridRef}
        role="grid"
        aria-labelledby={headingId}
        onKeyDown={onKeyDown}
        className="border-collapse text-sm"
      >
        <thead>
          <tr>
            {/* 1 January 2024 was a Monday. */}
            {Array.from({ length: 7 }, (_, i) => isoOf(2024, 0, i + 1)).map((day) => (
              <th
                key={day}
                scope="col"
                abbr={format(day, { weekday: "long" })}
                className="size-11 text-xs font-semibold text-muted-foreground"
              >
                {format(day, { weekday: "short" })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => (
                <td key={day} aria-selected={day === chosen} className="p-0">
                  {day.slice(0, 7) === first.slice(0, 7) && (
                    <button
                      ref={day === cursor ? cursorRef : undefined}
                      type="button"
                      tabIndex={day === cursor ? 0 : -1}
                      aria-label={format(day, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                      aria-current={day === today ? "date" : undefined}
                      onClick={() => {
                        onChoose(day);
                      }}
                      className={cn(
                        NAV_CLASS,
                        day === today && "border border-primary font-bold",
                        day === chosen &&
                          "bg-primary text-primary-foreground hover:bg-primary-hover",
                      )}
                    >
                      {Number(day.slice(8))}
                    </button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onChoose("");
          }}
          className={FOOT_CLASS}
        >
          {t("clear")}
        </button>
        <button
          type="button"
          onClick={() => {
            onChoose(today);
          }}
          className={FOOT_CLASS}
        >
          {t("today")}
        </button>
      </div>
    </div>
  );
}
