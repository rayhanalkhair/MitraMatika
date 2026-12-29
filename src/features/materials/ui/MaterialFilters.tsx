import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { ListSelect } from "@/components/ui/combobox";
import { Select } from "@/components/ui/select";
import { MATERIAL_STATUSES, type MaterialQuery } from "../schema/library";
import { MATERIALS_PATH } from "./materials-href";
import { control, primaryButton } from "./styles";

// No "use client": a plain GET form, so every result has a link of its own. The search works
// without JavaScript; the dropdowns need it. The folder being viewed is kept in a hidden field.
/** Search over titles and page text, and the grade, academic year and status filters. */
export function MaterialFilters({
  query,
  years,
}: {
  query: MaterialQuery;
  years: string[];
}) {
  const t = useTranslations("materials.library");
  const yearOptions =
    query.year && !years.includes(query.year) ? [query.year, ...years] : years;
  const any = { value: "", label: t("filters.any") };
  return (
    <form
      method="get"
      action={MATERIALS_PATH}
      role="search"
      aria-label={t("filters.label")}
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 shadow-card"
    >
      {query.folder ? <input type="hidden" name="folder" value={query.folder} /> : null}
      <div className="relative min-w-0">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <input
          type="search"
          name="q"
          defaultValue={query.q ?? ""}
          maxLength={100}
          aria-label={t("search.label")}
          placeholder={t("search.placeholder")}
          className={`${control} pl-9`}
        />
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Filter id="materials-grade" label={t("filters.grade")}>
          <ListSelect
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
            className={control}
          />
        </Filter>
        <Filter id="materials-year" label={t("filters.year")}>
          <Select
            id="materials-year"
            name="year"
            defaultValue={query.year ?? ""}
            options={[any, ...yearOptions.map((year) => ({ value: year, label: year }))]}
            className={control}
          />
        </Filter>
        <Filter id="materials-status" label={t("filters.status")}>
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
            className={control}
          />
        </Filter>
      </div>
      <button type="submit" className={`${primaryButton} self-start`}>
        {t("filters.apply")}
      </button>
    </form>
  );
}

function Filter({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
