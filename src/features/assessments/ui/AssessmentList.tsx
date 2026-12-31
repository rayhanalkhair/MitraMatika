import { useLocale, useTimeZone, useTranslations } from "next-intl";
import Link from "next/link";
import { CalendarDays, ClipboardList, Lock, SearchX } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { StatusPill } from "@/components/ui/status-pill";
import type { ViewMode } from "@/components/ui/view-mode";
import { TrashAssessmentButton } from "@/features/trash/ui/TrashAssessmentButton";
import { formatBankDate } from "@/lib/format-date";
import { DEFAULT_TIMEZONE } from "@/lib/timezone-shared";
import type { AssessmentListItem } from "../service/assessments";
import { ASSESSMENTS_PATH } from "./list-href";
import { primaryButton } from "./styles";

const editorPath = (id: string) => `${ASSESSMENTS_PATH}/${id}`;

/**
 * One page of the teacher's assessments as cards or a table, each a link to its editor with a
 * move-to-trash button beside the link (not inside it: a button may not sit in a link).
 */
export function AssessmentList({
  items,
  view,
  filtered,
}: {
  items: AssessmentListItem[];
  view: ViewMode;
  /** Whether filters are on: an empty list then means they match nothing. */
  filtered: boolean;
}) {
  const t = useTranslations("assessments");
  const kinds = useTranslations("assessments.kinds");
  const viewer = { locale: useLocale(), timeZone: useTimeZone() ?? DEFAULT_TIMEZONE };
  const changed = (item: AssessmentListItem) => formatBankDate(item.updatedAt, viewer);
  const status = (item: AssessmentListItem) => (
    <StatusPill tone={item.status === "approved" ? "success" : "neutral"}>
      {item.status === "approved" && <Lock aria-hidden="true" className="size-4" />}
      {t(`list.status.${item.status}`)}
    </StatusPill>
  );
  const trash = (item: AssessmentListItem) => (
    <TrashAssessmentButton assessmentId={item.id} title={item.title} compact />
  );

  if (items.length === 0) {
    const Icon = filtered ? SearchX : ClipboardList;
    return (
      <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
        >
          <Icon className="size-7" />
        </span>
        <p className="font-heading text-lg font-bold">
          {filtered ? t("list.noMatch") : t("list.empty")}
        </p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {filtered ? t("list.noMatchHint") : t("list.emptyHint")}
        </p>
        {filtered && (
          <Link href={ASSESSMENTS_PATH} className={primaryButton}>
            {t("list.noMatchAction")}
          </Link>
        )}
      </div>
    );
  }

  if (view === "list") {
    const columns: DataColumn<AssessmentListItem>[] = [
      {
        key: "title",
        header: t("list.table.title"),
        primary: true,
        cell: (item) => (
          <Link
            href={editorPath(item.id)}
            className="block min-h-11 truncate leading-11 font-semibold underline-offset-4 hover:underline focus-visible:-outline-offset-2"
          >
            {item.title}
          </Link>
        ),
      },
      { key: "kind", header: t("list.table.kind"), cell: (item) => kinds(item.kind) },
      {
        key: "grade",
        header: t("list.table.grade"),
        cell: (item) => t("form.gradeOption", { grade: item.grade }),
      },
      {
        key: "items",
        header: t("list.table.items"),
        cell: (item) => t("list.itemCount", { count: item.itemCount }),
      },
      { key: "status", header: t("list.table.status"), cell: status },
      { key: "updated", header: t("list.table.updated"), cell: changed },
    ];
    return (
      <DataTable
        label={t("list.listLabel")}
        columns={columns}
        rows={items}
        rowKey={(item) => item.id}
        actions={{ header: t("list.table.actions"), cell: trash }}
      />
    );
  }

  return (
    <ul
      aria-label={t("list.listLabel")}
      className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2"
    >
      {items.map((item) => (
        <li key={item.id} className="relative min-w-0">
          <Link
            href={editorPath(item.id)}
            className="flex h-full min-h-11 min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 shadow-card transition-colors duration-150 hover:border-primary/40 hover:bg-accent/30"
          >
            <span className="flex flex-wrap items-start justify-between gap-2">
              <span className="min-w-0 font-heading font-semibold break-words">
                {item.title}
              </span>
              {status(item)}
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>{kinds(item.kind)}</span>
              <span>{t("form.gradeOption", { grade: item.grade })}</span>
              <span>{t("list.itemCount", { count: item.itemCount })}</span>
              <span>{t("list.sectionCount", { count: item.sectionCount })}</span>
            </span>
            <span className="mt-auto inline-flex items-center gap-1 pe-12 text-sm text-muted-foreground">
              <CalendarDays aria-hidden="true" className="size-4" />
              {t("list.updated", { date: changed(item) })}
            </span>
          </Link>
          <span className="absolute end-2 bottom-2">{trash(item)}</span>
        </li>
      ))}
    </ul>
  );
}
