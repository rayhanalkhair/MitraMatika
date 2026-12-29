"use client";

import { useTranslations } from "next-intl";
import type { ReviewQuestion } from "../service/review";
import { displayStatus, isException, type JobState } from "./status-meta";

export const REVIEW_FILTERS = ["all", "needsReview", "undecided"] as const;
export type ReviewFilter = (typeof REVIEW_FILTERS)[number];
export type FilterCounts = Record<ReviewFilter, number>;

type Filterable = Pick<ReviewQuestion, "decision" | "banked" | "verification">;

const undecided = (question: Filterable) =>
  question.decision === "draft" && !question.banked;

/**
 * "Perlu ditinjau": an undecided question whose checks are uncertain or contradicted (the ones with
 * a badge). "Belum diputuskan": every undecided question. A banked question is decided.
 */
export function matchesFilter(
  question: Filterable,
  filter: ReviewFilter,
  jobState: JobState,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "needsReview":
      return (
        undecided(question) && isException(displayStatus(question.verification, jobState))
      );
    case "undecided":
      return undecided(question);
  }
}

export function filterCounts(questions: Filterable[], jobState: JobState): FilterCounts {
  const count = (filter: ReviewFilter) =>
    questions.filter((question) => matchesFilter(question, filter, jobState)).length;
  return {
    all: questions.length,
    needsReview: count("needsReview"),
    undecided: count("undecided"),
  };
}

/** Three chips with counts (design 2.2). Pressed state is the filter in use. */
export function ReviewFilters({
  value,
  counts,
  onChange,
}: {
  value: ReviewFilter;
  counts: FilterCounts;
  onChange: (filter: ReviewFilter) => void;
}) {
  const t = useTranslations("review.filters");
  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap gap-2">
      {REVIEW_FILTERS.map((filter) => {
        const pressed = filter === value;
        return (
          <button
            key={filter}
            type="button"
            aria-pressed={pressed}
            onClick={() => {
              onChange(filter);
            }}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-colors duration-150 ${
              pressed
                ? "border-primary bg-accent text-accent-foreground"
                : "border-input bg-card text-foreground hover:bg-secondary"
            }`}
          >
            {`${t(filter)} `}
            <span className={pressed ? "font-semibold" : "text-muted-foreground"}>
              {counts[filter]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
