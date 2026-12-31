import { useId, type ReactNode } from "react";

// One group of controls inside a step of the create-questions form: a heading and the controls.
export function StepCard({
  title,
  named = true,
  hideTitle = false,
  hint,
  actions,
  children,
}: {
  title: string;
  // Off when the title repeats the step's own name: two regions may not share one.
  named?: boolean;
  hideTitle?: boolean;
  // A help button right after the title.
  hint?: ReactNode;
  // Shown at the right of the title.
  actions?: ReactNode;
  children: ReactNode;
}) {
  const headingId = useId();
  const heading = (
    <h3
      id={headingId}
      className={hideTitle ? "sr-only" : "font-heading text-lg font-bold text-foreground"}
    >
      {title}
    </h3>
  );
  return (
    <section
      aria-labelledby={named ? headingId : undefined}
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-card sm:p-6"
    >
      {actions ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {heading}
          {actions}
        </div>
      ) : hint ? (
        <div className="flex items-center gap-1">
          {heading}
          {hint}
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}
