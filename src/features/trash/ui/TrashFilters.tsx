"use client";

import { useLocale, useTranslations } from "next-intl";
import { DatePicker } from "@/components/ui/date-picker";
import { FilterBar, FilterField, type FilterChip } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { formatBankDate } from "@/lib/format-date";
import { TRASH_KINDS, type TrashQuery } from "../schema/trash-query";
import { TRASH_PATH, trashHref } from "./trash-href";

export function TrashFilters({
  query,
  total,
  matching,
}: {
  query: TrashQuery;
  total: number;
  /** How many the filters keep, given only while one is on. */
  matching?: number;
}) {
  const t = useTranslations("trash.filters");
  const tKinds = useTranslations("trash.kinds");
  const locale = useLocale();
  // A date-only value shown as a calendar date, whatever the viewer's timezone.
  const day = (value: string) =>
    formatBankDate(`${value}T12:00:00Z`, { locale, timeZone: "UTC" });

  const chips: FilterChip[] = [];
  const add = (key: keyof TrashQuery, label: string) => {
    chips.push({ key, label, href: trashHref(query, { [key]: undefined }) });
  };
  if (query.q !== undefined) add("q", t("pillQ", { q: query.q }));
  if (query.kind) add("kind", tKinds(query.kind));
  if (query.from) add("from", t("pillFrom", { date: day(query.from) }));
  if (query.to) add("to", t("pillTo", { date: day(query.to) }));

  return (
    <FilterBar
      action={TRASH_PATH}
      applied={trashHref(query)}
      label={t("form")}
      search={{
        name: "q",
        label: t("search"),
        placeholder: t("search"),
        defaultValue: query.q,
      }}
      activeCount={chips.filter((chip) => chip.key !== "q").length}
      chips={chips}
      resetHref={TRASH_PATH}
      count={
        matching === undefined
          ? t("count", { count: total })
          : t("countFiltered", { matching, total })
      }
      fields={
        <>
          <FilterField label={t("kind")} htmlFor="trash-kind">
            <Select
              id="trash-kind"
              name="kind"
              defaultValue={query.kind ?? ""}
              options={[
                { value: "", label: t("all") },
                ...TRASH_KINDS.map((value) => ({ value, label: tKinds(value) })),
              ]}
            />
          </FilterField>
          <FilterField label={t("from")} htmlFor="trash-from">
            <DatePicker id="trash-from" name="from" defaultValue={query.from ?? ""} />
          </FilterField>
          <FilterField label={t("to")} htmlFor="trash-to">
            <DatePicker id="trash-to" name="to" defaultValue={query.to ?? ""} />
          </FilterField>
          <FilterField label={t("sort")} htmlFor="trash-sort">
            <Select
              id="trash-sort"
              name="sort"
              defaultValue={query.sort === "newest" ? "" : query.sort}
              options={[
                { value: "", label: t("newest") },
                { value: "soonest", label: t("soonest") },
              ]}
            />
          </FilterField>
        </>
      }
    />
  );
}
