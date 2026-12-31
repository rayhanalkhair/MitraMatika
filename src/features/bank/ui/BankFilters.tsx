"use client";

import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SearchableSelect } from "@/components/ui/combobox";
import { DatePicker } from "@/components/ui/date-picker";
import { FilterBar, FilterField, type FilterChip } from "@/components/ui/filter-bar";
import { Select } from "@/components/ui/select";
import { formatBankDate } from "@/lib/format-date";
import { COGNITIVE_LEVELS, ENABLED_QUESTION_TYPES } from "@/lib/question-types";
import { BANK_SORTS, BANK_STATUSES, type BankQuery } from "../schema/bank-query";
import { BANK_PATH, bankHref, bankParams, type FilterKey } from "./bank-href";

export interface BankFacets {
  grades: number[];
  elements: { id: string; name: string }[];
  topics: { id: string; title: string }[];
}

// The filters with a field in the panel, which are also the ones its button counts.
const PANEL_FILTERS = [
  "grade",
  "elementId",
  "topicId",
  "type",
  "level",
  "difficulty",
  "status",
  "stimulus",
  "from",
  "to",
] as const;

// The bank's search, filters, count and removable pills.
export function BankFilters({
  query,
  facets,
  total,
  matching,
  actions,
}: {
  query: BankQuery;
  facets: BankFacets;
  /** The size of the whole bank. */
  total: number;
  /** How many the filters keep, given only while one is on. */
  matching?: number;
  actions?: ReactNode;
}) {
  const t = useTranslations("bank.filters");
  const tb = useTranslations("bank");
  const tr = useTranslations("review");
  const tTypes = useTranslations("generate.types");
  const locale = useLocale();
  const any = { value: "", label: t("all") };
  // A bookmarked value may be gone from the facets: it still needs a name, and to be posted.
  const offering = (options: { value: string; label: string }[], current = "") =>
    current === "" || options.some((option) => option.value === current)
      ? [any, ...options]
      : [any, ...options, { value: current, label: t("unknown") }];
  // A date-only value shown as a calendar date, whatever the viewer's timezone.
  const day = (value: string) =>
    formatBankDate(`${value}T12:00:00Z`, { locale, timeZone: "UTC" });
  const chips: FilterChip[] = [];
  const add = (key: FilterKey, label: string | undefined) => {
    if (label !== undefined) {
      chips.push({ key, label, href: bankHref(query, { [key]: undefined }) });
    }
  };
  if (query.q !== undefined) add("q", t("pill.q", { q: query.q }));
  if (query.grade !== undefined) add("grade", t("gradeOption", { grade: query.grade }));
  if (query.elementId !== undefined) {
    add(
      "elementId",
      facets.elements.find((e) => e.id === query.elementId)?.name ?? t("unknown"),
    );
  }
  if (query.topicId !== undefined) {
    add(
      "topicId",
      facets.topics.find((x) => x.id === query.topicId)?.title ?? t("unknown"),
    );
  }
  if (query.difficulty !== undefined)
    add("difficulty", tr(`difficulty.${query.difficulty}`));
  if (query.status !== undefined) add("status", tr(`statuses.${query.status}`));
  if (query.stimulus !== undefined) add("stimulus", t("stimulus"));
  if (query.from !== undefined) add("from", t("pill.from", { date: day(query.from) }));
  if (query.to !== undefined) add("to", t("pill.to", { date: day(query.to) }));
  if (query.origin !== undefined) add("origin", t(`origins.${query.origin}`));
  if (query.type !== undefined) add("type", tTypes(query.type));
  if (query.level !== undefined) add("level", query.level.toUpperCase());

  return (
    <FilterBar
      action={BANK_PATH}
      applied={bankHref(query)}
      label={t("form")}
      hidden={bankParams(query, [...PANEL_FILTERS, "sort", "q", "page"])}
      search={{
        name: "q",
        label: tb("search.label"),
        placeholder: tb("search.placeholder"),
        defaultValue: query.q,
      }}
      activeCount={PANEL_FILTERS.filter((key) => query[key] !== undefined).length}
      chips={chips}
      resetHref={BANK_PATH}
      count={
        <span data-testid="bank-count">
          {matching === undefined
            ? tb("count", { count: total })
            : tb("countFiltered", { matching, total })}
        </span>
      }
      actions={actions}
      fields={
        <>
          <FilterField label={t("grade")} htmlFor="bank-grade">
            <Select
              id="bank-grade"
              name="grade"
              defaultValue={String(query.grade ?? "")}
              options={offering(
                facets.grades.map((grade) => ({
                  value: String(grade),
                  label: t("gradeOption", { grade }),
                })),
                String(query.grade ?? ""),
              )}
            />
          </FilterField>
          <FilterField label={t("element")} htmlFor="bank-element">
            <Select
              id="bank-element"
              name="elementId"
              defaultValue={query.elementId ?? ""}
              options={offering(
                facets.elements.map(({ id, name }) => ({ value: id, label: name })),
                query.elementId,
              )}
            />
          </FilterField>
          <FilterField label={t("topic")} htmlFor="bank-topic">
            <SearchableSelect
              id="bank-topic"
              name="topicId"
              defaultValue={query.topicId ?? ""}
              options={offering(
                facets.topics.map(({ id, title }) => ({ value: id, label: title })),
                query.topicId,
              )}
            />
          </FilterField>
          <FilterField label={t("type")} htmlFor="bank-type">
            <Select
              id="bank-type"
              name="type"
              defaultValue={query.type ?? ""}
              options={[
                any,
                ...ENABLED_QUESTION_TYPES.map((value) => ({
                  value,
                  label: tTypes(value),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("level")} htmlFor="bank-level">
            <Select
              id="bank-level"
              name="level"
              defaultValue={query.level ?? ""}
              options={[
                any,
                ...COGNITIVE_LEVELS.map((value) => ({
                  value,
                  label: value.toUpperCase(),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("difficulty")} htmlFor="bank-difficulty">
            <Select
              id="bank-difficulty"
              name="difficulty"
              defaultValue={query.difficulty ?? ""}
              options={[
                any,
                ...(["mudah", "sedang", "sulit"] as const).map((value) => ({
                  value,
                  label: tr(`difficulty.${value}`),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("status")} htmlFor="bank-status">
            <Select
              id="bank-status"
              name="status"
              defaultValue={query.status ?? ""}
              options={[
                any,
                ...BANK_STATUSES.map((value) => ({
                  value,
                  label: tr(`statuses.${value}`),
                })),
              ]}
            />
          </FilterField>
          <FilterField label={t("from")} htmlFor="bank-from">
            <DatePicker id="bank-from" name="from" defaultValue={query.from ?? ""} />
          </FilterField>
          <FilterField label={t("to")} htmlFor="bank-to">
            <DatePicker id="bank-to" name="to" defaultValue={query.to ?? ""} />
          </FilterField>
          <FilterField label={t("sort")} htmlFor="bank-sort">
            <Select
              id="bank-sort"
              name="sort"
              defaultValue={query.sort}
              options={BANK_SORTS.map((value) => ({
                value,
                label: t(`sorts.${value}`),
              }))}
            />
          </FilterField>
          <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium">
            <input
              type="checkbox"
              name="stimulus"
              value="1"
              defaultChecked={query.stimulus === "1"}
              className="size-6 shrink-0 accent-primary"
            />
            {t("stimulus")}
          </label>
        </>
      }
    />
  );
}
