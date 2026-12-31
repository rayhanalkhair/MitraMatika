import { useTranslations } from "next-intl";
import Link from "next/link";
import { BookOpenCheck, FileImage, FileText, FolderOpen, Search } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { StatusPill } from "@/components/ui/status-pill";
import type { ViewMode } from "@/components/ui/view-mode";
import { TrashMaterialButton } from "@/features/trash/ui/TrashMaterialButton";
import type { MaterialQuery } from "../schema/library";
import type { MaterialListItem } from "../service/library";
import { hasFilters, MATERIALS_PATH, withoutFilters } from "./materials-href";
import { cn } from "@/lib/utils";
import { STATUS_META, statusOf } from "./status-meta";
import { card } from "./styles";

const href = (item: MaterialListItem) => `${MATERIALS_PATH}/${item.id}`;
const kindOf = (item: MaterialListItem) =>
  item.kind === "docx" || item.kind === "image" ? item.kind : "pdf";

// No "use client": a Server Component of the materials page.
/**
 * The materials as cards or as a table: title (a link to the detail page), kind, status (icon and
 * words), grade, academic year, pages, folder, and where a search matched. Three empty states:
 * nothing uploaded yet, an empty folder, or nothing matches the search and filters.
 */
export function MaterialList({
  items,
  libraryTotal,
  query,
  view = "card",
}: {
  items: MaterialListItem[];
  /** All of the teacher's materials, whatever the filters. */
  libraryTotal: number;
  query: MaterialQuery;
  view?: ViewMode;
}) {
  const t = useTranslations("materials.library");
  if (items.length === 0) {
    const filtered = libraryTotal > 0 && hasFilters(query);
    const emptyFolder = libraryTotal > 0 && !filtered && query.folder !== undefined;
    return (
      <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
        <span
          aria-hidden="true"
          className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
        >
          {filtered ? <Search className="size-7" /> : <FolderOpen className="size-7" />}
        </span>
        <p className="font-heading text-lg font-bold">
          {filtered ? t("noMatches") : emptyFolder ? t("emptyFolder") : t("empty")}
        </p>
        {filtered ? (
          <Link
            href={withoutFilters(query)}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
          >
            {t("resetFilters")}
          </Link>
        ) : (
          <p className="max-w-sm text-sm text-muted-foreground">
            {emptyFolder ? t("emptyFolderHint") : t("emptyHint")}
          </p>
        )}
      </div>
    );
  }
  if (view === "list") return <MaterialTable items={items} />;
  return (
    <ul aria-label={t("listLabel")} className="grid min-w-0 gap-3 xl:grid-cols-2">
      {items.map((item) => (
        <MaterialCard key={item.id} item={item} />
      ))}
    </ul>
  );
}

function Status({ item, bare }: { item: MaterialListItem; bare?: boolean }) {
  const t = useTranslations("materials.library");
  const status = statusOf(item.status);
  const { tone, icon: StatusIcon, iconClass } = STATUS_META[status];
  return (
    // In the table the words and colour alone: a pill would not fit beside the folders.
    <StatusPill tone={tone} className={bare ? "border-0 bg-transparent px-0" : undefined}>
      <StatusIcon aria-hidden="true" className={cn("size-4", iconClass)} />
      {t(`status.${status}`)}
    </StatusPill>
  );
}

function MaterialCard({ item }: { item: MaterialListItem }) {
  const t = useTranslations("materials.library");
  const KindIcon = item.kind === "image" ? FileImage : FileText;
  return (
    <li className={card}>
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-accent text-primary"
        >
          <KindIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Link
            href={href(item)}
            className="min-h-11 font-heading font-semibold break-words text-foreground hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {item.title}
          </Link>
          <span className="flex flex-wrap gap-x-3 gap-y-1 text-sm break-words text-muted-foreground">
            <span>{t(`kind.${kindOf(item)}`)}</span>
            {item.grade !== null && <span>{t("grade", { grade: item.grade })}</span>}
            {item.academicYear !== null && <span>{item.academicYear}</span>}
            {item.pageCount !== null && (
              <span>{t("pages", { count: item.pageCount })}</span>
            )}
            {item.folderName !== null && (
              <span className="min-w-0">{t("inFolder", { name: item.folderName })}</span>
            )}
          </span>
        </div>
        <TrashMaterialButton materialId={item.id} title={item.title} compact />
      </div>
      <span className="flex flex-wrap items-center gap-2">
        <Status item={item} />
        {item.structureConfirmed && (
          <StatusPill tone="ai">
            <BookOpenCheck aria-hidden="true" className="size-4" />
            {t("structureConfirmed")}
          </StatusPill>
        )}
        {item.matchPage !== null && (
          <span className="text-sm font-medium text-foreground">
            {t("matchPage", { page: item.matchPage })}
          </span>
        )}
      </span>
    </li>
  );
}

// Five columns, not one per fact: beside the folders there is no room for more.
function MaterialTable({ items }: { items: MaterialListItem[] }) {
  const t = useTranslations("materials.library");
  const two = (first: string, second: string | null) => (
    <span className="flex flex-col">
      <span>{first}</span>
      {second !== null && <span className="text-xs text-muted-foreground">{second}</span>}
    </span>
  );
  const columns: DataColumn<MaterialListItem>[] = [
    {
      key: "title",
      header: t("table.title"),
      primary: true,
      cell: (item) => {
        const more = [
          item.matchPage === null ? null : t("matchPage", { page: item.matchPage }),
          item.folderName === null ? null : t("inFolder", { name: item.folderName }),
          item.structureConfirmed ? t("structureConfirmed") : null,
        ].filter((fact) => fact !== null);
        return (
          <Link
            href={href(item)}
            className="flex min-h-11 min-w-0 flex-col justify-center underline-offset-4 hover:underline focus-visible:-outline-offset-2"
          >
            <span className="block truncate font-semibold">{item.title}</span>
            {more.length > 0 && (
              <span className="block truncate text-xs text-muted-foreground">
                {more.join(" · ")}
              </span>
            )}
          </Link>
        );
      },
    },
    {
      key: "kind",
      header: t("table.kind"),
      cell: (item) =>
        two(
          t(`kind.${kindOf(item)}`),
          item.pageCount === null ? null : t("pages", { count: item.pageCount }),
        ),
    },
    {
      key: "grade",
      header: t("table.grade"),
      cell: (item) => {
        if (item.grade !== null) {
          return two(t("grade", { grade: item.grade }), item.academicYear);
        }
        // A lone dash says nothing in the stacked rows of a phone.
        return item.academicYear === null ? (
          <span className="@max-xl:hidden">–</span>
        ) : (
          <span className="text-xs text-muted-foreground">{item.academicYear}</span>
        );
      },
    },
    {
      key: "status",
      header: t("table.status"),
      cell: (item) => <Status item={item} bare />,
    },
  ];
  return (
    <DataTable
      label={t("listLabel")}
      columns={columns}
      rows={items}
      rowKey={(item) => item.id}
      actions={{
        header: t("table.actions"),
        cell: (item) => (
          <TrashMaterialButton materialId={item.id} title={item.title} compact />
        ),
      }}
    />
  );
}
