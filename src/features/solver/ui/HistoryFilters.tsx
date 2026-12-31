"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { DatePicker } from "@/components/ui/date-picker";
import { FilterBar, FilterField, type FilterChip } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { formatBankDate } from "@/lib/format-date";
import {
  HISTORY_KINDS,
  HISTORY_STATUSES,
  type HistoryQuery,
} from "../schema/history-query";
import { HISTORY_PATH, historyHref } from "./history-href";

export function HistoryFilters({
  query,
  total,
  matching,
  actions,
}: {
  query: HistoryQuery;
  total: number;
  /** How many the filters keep, given only while one is on. */
  matching?: number;
  actions?: ReactNode;
}) {
  const t = useTranslations("solve.history");
  const tRecent = useTranslations("solve.recent");
  const locale = useLocale();
  const any = { value: "", label: t("all") };
  // A date-only value shown as a calendar date, whatever the viewer's timezone.
  const day = (value: string) =>
    formatBankDate(`${value}T12:00:00Z`, { locale, timeZone: "UTC" });
  const kindName = (kind: (typeof HISTORY_KINDS)[number]) =>
    kind === "text" ? tRecent("typed") : tRecent("photo");

  const chips: FilterChip[] = [];
  const add = (key: keyof HistoryQuery, label: string) => {
    chips.push({ key, label, href: historyHref(query, { [key]: undefined }) });
  };
  if (query.q !== undefined) add("q", t("pill.q", { q: query.q }));
  if (query.status) add("status", tRecent(`statuses.${query.status}`));
  if (query.kind) add("kind", kindName(query.kind));
  if (query.from) add("from", t("pill.from", { date: day(query.from) }));
  if (query.to) add("to", t("pill.to", { date: day(query.to) }));

  return (
    <FilterBar
      action={HISTORY_PATH}
      applied={historyHref(query)}
      label={t("form")}
      search={{
        name: "q",
        label: t("search"),
        placeholder: t("searchHint"),
        defaultValue: query.q,
      }}
      activeCount={chips.filter((chip) => chip.key !== "q").length}
      chips={chips}
      resetHref={HISTORY_PATH}
      count={
        matching === undefined
          ? t("count", { count: total })
          : t("countFiltered", { matching, total })
      }
      actions={actions}
      fields={
        <>
          <FilterField label={t("status")} htmlFor="history-status">
            <Select
              id="history-status"
              name="status"
              defaultValue={query.status ?? ""}
              options={[
                any,
                ...HISTORY_STATUSES.map((value) => ({
                  value,
                  label: tRecent(`statuses.${value}`),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("kind")} htmlFor="history-kind">
            <Select
              id="history-kind"
              name="kind"
              defaultValue={query.kind ?? ""}
              options={[
                any,
                ...HISTORY_KINDS.map((value) => ({ value, label: kindName(value) })),
              ]}
            />
          </FilterField>
          <FilterField label={t("from")} htmlFor="history-from">
            <DatePicker id="history-from" name="from" defaultValue={query.from ?? ""} />
          </FilterField>
          <FilterField label={t("to")} htmlFor="history-to">
            <DatePicker id="history-to" name="to" defaultValue={query.to ?? ""} />
          </FilterField>
        </>
      }
    />
  );
}
