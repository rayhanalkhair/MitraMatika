"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FilterBar, FilterField, type FilterChip } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { MATERIAL_STATUSES, type MaterialQuery } from "../schema/library";
import {
  hasFilters,
  MATERIALS_PATH,
  materialsHref,
  withoutFilters,
} from "./materials-href";

/** Search over titles and page text, the grade, academic year and status filters, and the count. */
export function MaterialFilters({
  query,
  years,
  matching,
  total,
  actions,
}: {
  query: MaterialQuery;
  years: string[];
  /** How many the folder and filters keep, given only while a filter is on. */
  matching?: number;
  /** How many there are without filters. */
  total: number;
  actions?: ReactNode;
}) {
  const t = useTranslations("materials.library");
  const yearOptions =
    query.year && !years.includes(query.year) ? [query.year, ...years] : years;
  const any = { value: "", label: t("filters.any") };
  const chips: FilterChip[] = [];
  const add = (key: "q" | "grade" | "year" | "status", label: string) => {
    chips.push({ key, label, href: materialsHref(query, { [key]: undefined }) });
  };
  if (query.q !== undefined) add("q", t("filters.words", { q: query.q }));
  if (query.grade !== undefined) add("grade", t("grade", { grade: query.grade }));
  if (query.year !== undefined) add("year", query.year);
  if (query.status !== undefined) add("status", t(`status.${query.status}`));

  return (
    <FilterBar
      action={MATERIALS_PATH}
      applied={materialsHref(query)}
      label={t("filters.label")}
      hidden={query.folder ? [["folder", query.folder]] : []}
      search={{
        name: "q",
        label: t("search.label"),
        placeholder: t("search.placeholder"),
        defaultValue: query.q,
      }}
      activeCount={chips.filter((chip) => chip.key !== "q").length}
      chips={chips}
      resetHref={hasFilters(query) ? withoutFilters(query) : undefined}
      count={
        matching === undefined
          ? t("count", { count: total })
          : t("countFiltered", { matching, total })
      }
      actions={actions}
      fields={
        <>
          <FilterField label={t("filters.grade")} htmlFor="materials-grade">
            <Select
              id="materials-grade"
              name="grade"
              defaultValue={String(query.grade ?? "")}
              options={[
                any,
                ...[7, 8, 9].map((grade) => ({
                  value: String(grade),
                  label: t("grade", { grade }),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("filters.year")} htmlFor="materials-year">
            <Select
              id="materials-year"
              name="year"
              defaultValue={query.year ?? ""}
              options={[
                any,
                ...yearOptions.map((year) => ({ value: year, label: year })),
              ]}
            />
          </FilterField>
          <FilterField label={t("filters.status")} htmlFor="materials-status">
            <Select
              id="materials-status"
              name="status"
              defaultValue={query.status ?? ""}
              options={[
                any,
                ...MATERIAL_STATUSES.map((status) => ({
                  value: status,
                  label: t(`status.${status}`),
                })),
              ]}
            />
          </FilterField>
        </>
      }
    />
  );
}
