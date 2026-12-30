"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { pickerHref } from "@/features/curriculum/service/picker";
import { useGradeSwitch } from "@/features/curriculum/ui/grade-switch";
import { DEFAULT_GRADE, GRADE_KEY, GRADES, type Grade } from "@/lib/grades";
import { cn } from "@/lib/utils";

/** Choosing a grade puts it in the URL; the page then lists that grade's topics. */
export function GradeSelector({
  selected = DEFAULT_GRADE,
  available = [DEFAULT_GRADE],
}: {
  selected?: Grade;
  // The grades the curriculum has topics for.
  available?: readonly Grade[] | undefined;
}) {
  const t = useTranslations("buatSoal");
  const router = useRouter();
  const [, startOwn] = useTransition();
  // Shared with the topic list where one is shown.
  const startTransition = useGradeSwitch()?.startSwitch ?? startOwn;
  // Checked at once; the URL stays the source of truth.
  const [checked, setChecked] = useOptimistic(selected);

  function choose(grade: Grade) {
    startTransition(() => {
      setChecked(grade);
      // The way back to an assessment stays; the page checks it before using it.
      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      const back = returnTo === null ? "" : `&returnTo=${encodeURIComponent(returnTo)}`;
      router.replace(`${pickerHref(grade, null)}${back}`, { scroll: false });
    });
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{t("gradeLegend")}</legend>
      <div className="grid grid-cols-3 gap-2">
        {GRADES.map((grade) => {
          const offered = available.includes(grade);
          const id = `grade-${String(grade)}`;
          return (
            <div key={grade}>
              {/* Not named "grade": the form posts the grade from its own hidden field. */}
              <input
                type="radio"
                name="grade-choice"
                id={id}
                value={grade}
                checked={grade === checked}
                onChange={() => {
                  choose(grade);
                }}
                disabled={!offered}
                className="peer sr-only"
              />
              <label
                htmlFor={id}
                className={cn(
                  "flex min-h-13 flex-col items-center justify-center gap-0.5 rounded-lg border px-2 text-center text-base transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 sm:flex-row sm:gap-2",
                  offered
                    ? "cursor-pointer border-border bg-card font-medium text-secondary-foreground peer-checked:border-primary peer-checked:bg-primary peer-checked:font-semibold peer-checked:text-primary-foreground hover:border-primary/40"
                    : "cursor-not-allowed border-border bg-muted text-muted-foreground",
                )}
              >
                {t(`grades.${GRADE_KEY[grade]}`)}
                {!offered && (
                  <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-border">
                    {t("soon")}
                  </span>
                )}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
