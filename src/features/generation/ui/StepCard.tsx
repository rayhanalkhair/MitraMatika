import { useId, type ReactNode } from "react";

// One group of controls inside a step of the create-questions form: a heading and the controls.
export function StepCard({ title, children }: { title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 shadow-card sm:p-6"
    >
      <h3 id={headingId} className="font-heading text-lg font-bold text-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}
