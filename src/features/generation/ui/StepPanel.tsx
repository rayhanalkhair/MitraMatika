"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { focusFirstInvalid } from "@/lib/forms/focus-first-invalid";

export const primaryStepClass =
  "inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-lg bg-primary px-8 py-3 text-base font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover disabled:opacity-60 sm:w-auto";

export const secondaryStepClass =
  "inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-lg border border-input bg-card px-6 py-3 text-base font-semibold transition-colors duration-150 hover:bg-secondary sm:w-auto";

// Where a step takes the focus: its heading, its first field, or its first field with an error.
export type StepFocus = "first" | "invalid";

function focusFirstField(panel: HTMLElement) {
  const field = [
    ...panel.querySelectorAll<HTMLElement>(
      "input:not([type='hidden']):not(:disabled), button:not(:disabled)",
    ),
  ].find((element) => !element.closest("[hidden]"));
  field?.focus();
}

// The field that takes the focus may already be in view while its message is not.
function showFirstError(panel: HTMLElement | null) {
  const error = [...(panel?.querySelectorAll("[role='alert']") ?? [])].find(
    (element) => !element.closest("[hidden]"),
  );
  // Missing where nothing is laid out (jsdom).
  (error as Partial<Element> | undefined)?.scrollIntoView?.({ block: "center" });
}

/** One step's panel. An inactive one is hidden, not removed: the form posts what is in the DOM. */
export function StepPanel({
  title,
  active,
  focus,
  children,
}: {
  title: string;
  active: boolean;
  // A new object asks for the focus.
  focus: { on?: StepFocus } | null;
  children: ReactNode;
}) {
  const headingId = useId();
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focus) return;
    if (focus.on === "invalid") {
      focusFirstInvalid(panel.current);
      showFirstError(panel.current);
    } else if (focus.on === "first" && panel.current) focusFirstField(panel.current);
    else heading.current?.focus();
  }, [focus]);
  return (
    <section
      ref={panel}
      data-panel=""
      aria-labelledby={headingId}
      hidden={!active}
      className="flex flex-col gap-4 sm:gap-6"
    >
      {/* The stepper shows the name; this one takes the focus when the step opens. */}
      <h2 id={headingId} ref={heading} tabIndex={-1} className="sr-only">
        {title}
      </h2>
      {children}
    </section>
  );
}
