"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const STEPS = ["topic", "questions", "summary"] as const;
export type StepName = (typeof STEPS)[number];

// Under 400 px the name goes below its number, or "Ringkasan" does not fit beside it.
const itemClass =
  "flex min-h-11 w-full min-w-0 items-center gap-2 max-[400px]:flex-col max-[400px]:justify-center max-[400px]:gap-1";

/** The three steps of "Buat Soal"; the ones already passed can be opened again. */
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
    <ol aria-label={t("label")} className="flex gap-2">
      {STEPS.map((name, index) => {
        const past = index < current;
        const content = (
          <>
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full border font-heading text-sm font-bold",
                index === current && "border-primary bg-primary text-primary-foreground",
                past && "border-primary text-primary",
                index > current && "border-border text-muted-foreground",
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
          </>
        );
        return (
          <li
            key={name}
            aria-current={index === current ? "step" : undefined}
            className="min-w-0 flex-1"
          >
            {past ? (
              <button
                type="button"
                className={cn(itemClass, "rounded-lg hover:bg-secondary")}
                onClick={() => {
                  onOpen(name);
                }}
              >
                {content}
              </button>
            ) : (
              <span className={itemClass}>{content}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
