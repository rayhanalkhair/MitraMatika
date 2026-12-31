"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FilterBar, FilterField, type FilterChip } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { ASSESSMENT_GRADES, ASSESSMENT_KINDS } from "../schema/assessment";
import { ASSESSMENT_STATUSES, type AssessmentQuery } from "../schema/list-query";
import { ASSESSMENTS_PATH, assessmentsHref } from "./list-href";

export function AssessmentFilters({
  query,
  total,
  matching,
  actions,
}: {
  query: AssessmentQuery;
  total: number;
  /** How many the filters keep, given only while one is on. */
  matching?: number;
  actions?: ReactNode;
}) {
  const t = useTranslations("assessments.list");
  const tForm = useTranslations("assessments.form");
  const kinds = useTranslations("assessments.kinds");
  const any = { value: "", label: t("all") };

  const chips: FilterChip[] = [];
  const add = (key: keyof AssessmentQuery, label: string) => {
    chips.push({ key, label, href: assessmentsHref(query, { [key]: undefined }) });
  };
  if (query.q !== undefined) add("q", t("searchPill", { q: query.q }));
  if (query.kind) add("kind", kinds(query.kind));
  if (query.grade) add("grade", tForm("gradeOption", { grade: query.grade }));
  if (query.status) add("status", t(`status.${query.status}`));

  return (
    <FilterBar
      action={ASSESSMENTS_PATH}
      applied={assessmentsHref(query)}
      label={t("form")}
      search={{
        name: "q",
        label: t("search"),
        placeholder: t("searchHint"),
        defaultValue: query.q,
      }}
      activeCount={chips.filter((chip) => chip.key !== "q").length}
      chips={chips}
      resetHref={ASSESSMENTS_PATH}
      count={
        matching === undefined
          ? t("count", { count: total })
          : t("countFiltered", { matching, total })
      }
      actions={actions}
      fields={
        <>
          <FilterField label={tForm("kind")} htmlFor="assessment-filter-kind">
            <Select
              id="assessment-filter-kind"
              name="kind"
              defaultValue={query.kind ?? ""}
              options={[
                any,
                ...ASSESSMENT_KINDS.map((value) => ({ value, label: kinds(value) })),
              ]}
            />
          </FilterField>
          <FilterField label={tForm("grade")} htmlFor="assessment-filter-grade">
            <Select
              id="assessment-filter-grade"
              name="grade"
              defaultValue={String(query.grade ?? "")}
              options={[
                any,
                ...ASSESSMENT_GRADES.map((grade) => ({
                  value: String(grade),
                  label: tForm("gradeOption", { grade }),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("statusLabel")} htmlFor="assessment-filter-status">
            <Select
              id="assessment-filter-status"
              name="status"
              defaultValue={query.status ?? ""}
              options={[
                any,
                ...ASSESSMENT_STATUSES.map((value) => ({
                  value,
                  label: t(`status.${value}`),
                })),
              ]}
            />
          </FilterField>
        </>
      }
    />
  );
}
