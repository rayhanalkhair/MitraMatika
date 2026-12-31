"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const STEPS = ["topic", "questions", "summary"] as const;
export type StepName = (typeof STEPS)[number];

/** The three steps of "Buat Soal"; opening a later one is checked by the form. */
export function StepNav({
  step,
  onOpen,
}: {
  step: StepName;
  onOpen: (step: StepName) => void;
}) {
  const t = useTranslations("generate.stepper");
  const current = STEPS.indexOf(step);
  return (
    <ol aria-label={t("label")} className="flex">
      {STEPS.map((name, index) => {
        const past = index < current;
        return (
          <li key={name} className="relative min-w-0 flex-1">
            {/* From the circle before to this one. */}
            {index > 0 && (
              <span
                aria-hidden="true"
                data-connector={index <= current ? "done" : "ahead"}
                className="absolute top-5 right-[calc(50%+1.25rem)] h-0.5 w-[calc(100%-2.5rem)] -translate-y-1/2 bg-border"
              >
                <span
                  className={cn(
                    "motion-line absolute inset-0 origin-left bg-primary",
                    index <= current ? "scale-x-100" : "scale-x-0",
                  )}
                />
              </span>
            )}
            <button
              type="button"
              aria-current={index === current ? "step" : undefined}
              className="flex min-h-11 w-full min-w-0 flex-col items-center gap-1 rounded-lg py-1 transition-colors duration-150 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              onClick={() => {
                onOpen(name);
              }}
            >
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border-2 font-heading text-sm font-bold transition-colors duration-(--motion)",
                  index === current &&
                    "border-primary bg-primary text-primary-foreground",
                  past && "border-primary bg-card text-primary",
                  index > current && "border-border bg-card text-muted-foreground",
                )}
              >
                {past ? <Check aria-hidden="true" className="size-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  "max-w-full truncate text-sm",
                  index === current ? "font-bold" : "text-muted-foreground",
                )}
              >
                {t(name)}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
