"use client";

import { ListFilter, Search, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Form from "next/form";
import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { cn } from "@/lib/utils";
import { Collapse } from "./collapse";

export interface FilterChip {
  key: string;
  label: string;
  /** The same view without this filter. */
  href: string;
}

export interface FilterBarProps {
  /** The page the GET form goes to. */
  action: string;
  /** Names what is applied now, such as the page's own URL: on a new one the fields start again. */
  applied: string;
  /** The form's accessible name. */
  label: string;
  /** Query params kept as they are: those without a control in the bar. */
  hidden?: readonly (readonly [string, string])[];
  search?: {
    name: string;
    label: string;
    placeholder: string;
    defaultValue?: string;
  };
  /** `FilterField`s with a `name`d control each, uncontrolled, with the applied value as default. */
  fields: ReactNode;
  activeCount: number;
  chips: readonly FilterChip[];
  /** Offered while there are chips. */
  resetHref?: string;
  count?: ReactNode;
  /** At the far right of the line. Buttons in here must be `type="button"`. */
  actions?: ReactNode;
}

const BUTTON =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none";
const OUTLINED = cn(BUTTON, "border bg-card text-foreground hover:bg-accent");
const FILLED = cn(BUTTON, "bg-primary text-primary-foreground hover:bg-primary-hover");

// Tailwind's `sm`: from here the panel sits under the line, below it it covers the screen.
const WIDE = "(min-width: 640px)";
const FOCUSABLE =
  "a[href], button:not(:disabled), input:not(:disabled):not([type=hidden]):not([aria-hidden]), [tabindex='0']";

// A field's message appears as the field is left and would move a button from under the pointer.
const stayPut = (event: MouseEvent) => {
  event.preventDefault();
};

export function FilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={htmlFor} className="text-sm font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

/**
 * The filters of a list as one GET form, so the URL is the state: a search box, a button that
 * opens a panel of fields, the count and the page's actions. The page is not reloaded, so what
 * runs on it (an upload) goes on.
 */
export function FilterBar({
  action,
  applied,
  label,
  hidden = [],
  search,
  fields,
  activeCount,
  chips,
  resetHref,
  count,
  actions,
}: FilterBarProps) {
  const t = useTranslations("common.filterBar");
  const panelId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const fieldsRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  // What was done in the bar, for where focus goes once it is applied: a number is a removed chip.
  const done = useRef<"search" | "filter" | number | null>(null);
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  // A new key puts every field back to the applied value.
  const [round, setRound] = useState(0);

  function cancel() {
    setOpen(false);
    setRound((n) => n + 1);
    toggleRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    fieldsRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const wide = window.matchMedia(WIDE);
    const onChange = (event: { matches: boolean }) => {
      setSheet(!event.matches);
    };
    // An open dropdown or calendar takes Escape for itself.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) cancel();
    };
    wide.addEventListener("change", onChange);
    document.addEventListener("keydown", onKey);
    return () => {
      wide.removeEventListener("change", onChange);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function keepTabInside(event: KeyboardEvent<HTMLDivElement>) {
    if (!sheet || event.key !== "Tab") return;
    const inside = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const edge = event.shiftKey ? inside[0] : inside.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? inside.at(-1) : inside[0])?.focus();
  }

  // The search box is set, not remounted, so it can keep focus.
  const searched = search?.defaultValue ?? "";
  useEffect(() => {
    if (searchRef.current) searchRef.current.value = searched;
  }, [searched]);

  // Applying removes what had focus (a chip, the reset link, the panel).
  useEffect(() => {
    const from = done.current;
    done.current = null;
    if (from === null) return;
    const next =
      typeof from === "number"
        ? chipsRef.current?.querySelectorAll("a")[from]
        : from === "search"
          ? searchRef.current
          : null;
    (next ?? toggleRef.current)?.focus();
  }, [applied]);

  // An empty control is left out of the URL: a disabled field is not submitted. They are enabled
  // again right after, so a back navigation does not restore disabled controls.
  function submit(event: SyntheticEvent<HTMLFormElement>) {
    done.current = document.activeElement === searchRef.current ? "search" : "filter";
    // Applying the same filters again leads nowhere new: the panel closes by itself.
    if (open) toggleRef.current?.focus();
    setOpen(false);
    const dropped: HTMLInputElement[] = [];
    for (const el of event.currentTarget.elements) {
      if (el instanceof HTMLInputElement && el.value === "") {
        el.disabled = true;
        dropped.push(el);
      }
    }
    setTimeout(() => {
      for (const el of dropped) el.disabled = false;
    }, 0);
  }

  return (
    <Form
      action={action}
      role="search"
      aria-label={label}
      onSubmit={submit}
      className="flex min-w-0 flex-col gap-3"
    >
      {hidden.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {search && (
          <div className="relative min-w-40 flex-1 sm:max-w-sm">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              ref={searchRef}
              type="search"
              name={search.name}
              defaultValue={search.defaultValue ?? ""}
              maxLength={100}
              aria-label={search.label}
              placeholder={search.placeholder}
              className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-card pr-3 pl-9 text-sm"
            />
          </div>
        )}
        <button
          ref={toggleRef}
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => {
            if (open) {
              cancel();
              return;
            }
            setSheet(!window.matchMedia(WIDE).matches);
            setOpen(true);
          }}
          className={FILLED}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          {t("title")}
          {activeCount > 0 && (
            <span className="rounded-full bg-primary-foreground px-2 text-xs text-primary">
              {activeCount}
            </span>
          )}
        </button>
        {count !== undefined && <p className="text-sm text-muted-foreground">{count}</p>}
        {/* A dialog opened from here is portaled out, but React still bubbles its forms' submit. */}
        <div
          onSubmit={(event) => {
            event.stopPropagation();
          }}
          className="ml-auto flex flex-wrap items-center justify-end gap-2"
        >
          {chips.length > 0 && resetHref && (
            <Link
              href={resetHref}
              onClick={() => {
                done.current = "filter";
              }}
              className={OUTLINED}
            >
              {t("reset")}
            </Link>
          )}
          {actions}
        </div>
      </div>

      <Collapse
        open={!open && chips.length > 0}
        unmount
        className="[--collapse-gap:0.75rem]"
      >
        <div
          ref={chipsRef}
          role="group"
          aria-label={t("active")}
          className="flex flex-wrap items-center gap-2"
        >
          {chips.map((chip, index) => (
            <Link
              key={chip.key}
              href={chip.href}
              onClick={() => {
                done.current = index;
              }}
              aria-label={t("remove", { label: chip.label })}
              className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border bg-accent px-4 text-sm font-medium text-accent-foreground transition-colors duration-150 hover:bg-accent/70"
            >
              <span className="min-w-0 truncate">{chip.label}</span>
              <X aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          ))}
        </div>
      </Collapse>

      <Collapse
        id={panelId}
        open={open}
        role={sheet ? "dialog" : "group"}
        aria-modal={sheet || undefined}
        aria-label={t("title")}
        onKeyDown={keepTabInside}
        className="motion-sheet [--collapse-gap:0.75rem]"
      >
        <div className="fixed inset-0 z-50 flex flex-col gap-4 overflow-y-auto bg-card p-4 sm:static sm:z-auto sm:overflow-visible sm:rounded-lg sm:border sm:shadow-card">
          <div className="flex items-center justify-between sm:hidden">
            <p className="flex items-center gap-2 font-heading text-lg font-bold">
              <ListFilter aria-hidden="true" className="size-5" />
              {t("title")}
            </p>
            <button
              type="button"
              onClick={cancel}
              aria-label={t("close")}
              className={cn(OUTLINED, "size-11 px-0")}
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div
            key={`${String(round)} ${applied}`}
            ref={fieldsRef}
            className="grid min-w-0 grid-cols-1 content-start items-start gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {fields}
          </div>
          <div className="mt-auto flex justify-end gap-2 border-t pt-4">
            <button
              type="button"
              onMouseDown={stayPut}
              onClick={cancel}
              className={OUTLINED}
            >
              {t("cancel")}
            </button>
            <button type="submit" onMouseDown={stayPut} className={FILLED}>
              {t("apply")}
            </button>
          </div>
        </div>
      </Collapse>
    </Form>
  );
}
