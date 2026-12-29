"use client";

import { CalendarDays } from "lucide-react";
import { useRef, useState } from "react";
import { useController, type Control } from "react-hook-form";
import type { FieldA11y } from "@/components/forms/Field";
import { inputClass } from "@/components/forms/field-styles";
import type { AssessmentFormFields } from "../schema/assessment";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

function toDisplay(value: string): string {
  const match = ISO.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Day, month, year, with or without separators. Anything else is kept for the schema to refuse. */
function toIso(text: string): string {
  const typed = text.trim();
  const match =
    /^(\d{1,2})[/.-](\d{1,2})[/.-]([1-9]\d{3})$/.exec(typed) ??
    /^(\d{2})(\d{2})([1-9]\d{3})$/.exec(typed);
  if (!match) return typed;
  const [, day, month, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

/**
 * The exam date, shown and typed as dd/mm/yyyy whatever the browser's language (a native date
 * input follows the browser). The form's value and the posted field stay `yyyy-mm-dd`; the
 * calendar button opens the browser's own date picker.
 */
export function DateField<TOut>({
  id,
  control,
  disabled,
  a11y,
  pickLabel,
}: {
  id: string;
  control: Control<AssessmentFormFields, unknown, TOut>;
  disabled: boolean;
  a11y: FieldA11y;
  pickLabel: string;
}) {
  const {
    field: { value, ref, onChange, onBlur },
  } = useController({ control, name: "examDate" });
  const [text, setText] = useState(() => toDisplay(value));
  const picker = useRef<HTMLInputElement>(null);
  // Missing in older browsers, and refused by some outside a direct tap: the typed field remains.
  function openPicker() {
    try {
      picker.current?.showPicker();
    } catch {
      // Nothing to do: the date can always be typed.
    }
  }

  return (
    <div className="flex min-w-0 gap-2">
      <input
        id={id}
        ref={ref}
        value={text}
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
        onChange={(event) => {
          setText(event.target.value);
          onChange(toIso(event.target.value));
        }}
        onBlur={() => {
          setText(toDisplay(value));
          onBlur();
        }}
        {...a11y}
        className={`${inputClass} flex-1`}
      />
      <input type="hidden" name="examDate" value={value} />
      <div className="relative size-11 shrink-0">
        <button
          type="button"
          aria-label={pickLabel}
          disabled={disabled}
          onClick={openPicker}
          className="inline-flex size-11 items-center justify-center rounded-lg border bg-card text-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
        >
          <CalendarDays aria-hidden="true" className="size-4" />
        </button>
        {/* Over the button for pointers: iOS opens a date picker only from a tap on the input. The
            button stays for the keyboard and screen readers. */}
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={ISO.test(value) ? value : ""}
          disabled={disabled}
          onClick={openPicker}
          onChange={(event) => {
            setText(toDisplay(event.target.value));
            onChange(event.target.value);
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
    </div>
  );
}
