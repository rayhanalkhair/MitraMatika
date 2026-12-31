import { useLocale, useTimeZone, useTranslations } from "next-intl";
import Link from "next/link";
import { History, SearchX } from "lucide-react";
import { MathLine } from "@/components/math/MathLine";
import { MathText } from "@/components/math/MathText";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import type { ViewMode } from "@/components/ui/view-mode";
import { primaryButton } from "@/features/materials/ui/styles";
import { formatBankDate } from "@/lib/format-date";
import { DEFAULT_TIMEZONE } from "@/lib/timezone-shared";
import type { RecentSession } from "../service/sessions";
import { HISTORY_PATH } from "./history-href";
import { SessionKind, sessionHref, SessionStatusText } from "./session-meta";

export function HistoryList({
  items,
  view,
  filtered,
}: {
  items: RecentSession[];
  view: ViewMode;
  /** Whether filters are on: an empty list then means they match nothing. */
  filtered: boolean;
}) {
  const t = useTranslations("solve.history");
  const tRecent = useTranslations("solve.recent");
  const viewer = { locale: useLocale(), timeZone: useTimeZone() ?? DEFAULT_TIMEZONE };
  const excerpt = (item: RecentSession) =>
    (item.excerptMd || tRecent("untitled")).replaceAll("$$", "$");
  const sent = (item: RecentSession) => formatBankDate(item.createdAt, viewer);

  if (items.length === 0) {
    const Icon = filtered ? SearchX : History;
    return (
      <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
        >
          <Icon className="size-7" />
        </span>
        <p className="font-heading text-lg font-bold">
          {filtered ? t("noMatch") : tRecent("empty")}
        </p>
        {filtered && (
          <p className="max-w-sm text-sm text-muted-foreground">{t("noMatchHint")}</p>
        )}
        <Link href={filtered ? HISTORY_PATH : "/solve"} className={primaryButton}>
          {filtered ? t("noMatchAction") : t("solve")}
        </Link>
      </div>
    );
  }

  if (view === "card") {
    return (
      <ul
        aria-label={t("title")}
        className="grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2"
      >
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <Link
              href={sessionHref(item.id)}
              className="flex h-full min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 shadow-card transition-colors duration-150 hover:border-primary/40 hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <MathText
                text={excerpt(item)}
                className="line-clamp-2 min-w-0 font-semibold break-words"
              />
              <span className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
                <SessionKind inputKind={item.inputKind} />
                <SessionStatusText session={item} />
                <span className="ml-auto">{sent(item)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    );
  }

  const columns: DataColumn<RecentSession>[] = [
    {
      key: "problem",
      header: t("table.problem"),
      primary: true,
      cell: (item) => (
        <Link
          href={sessionHref(item.id)}
          className="flex min-h-11 min-w-0 flex-col justify-center font-semibold underline-offset-4 hover:underline focus-visible:-outline-offset-2"
        >
          <MathLine text={excerpt(item)} />
        </Link>
      ),
    },
    {
      key: "kind",
      header: t("table.kind"),
      cell: (item) => <SessionKind inputKind={item.inputKind} />,
    },
    {
      key: "status",
      header: t("table.status"),
      cell: (item) => <SessionStatusText session={item} />,
    },
    { key: "sent", header: t("table.sent"), cell: sent },
  ];
  return (
    <DataTable
      label={t("title")}
      columns={columns}
      rows={items}
      rowKey={(item) => item.id}
    />
  );
}
