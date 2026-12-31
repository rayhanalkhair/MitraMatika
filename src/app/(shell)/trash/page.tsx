import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { Pagination } from "@/components/ui/pagination";
import { requireAllowedUser } from "@/features/auth";
import { getTrashPage, TRASH_PAGE_SIZE, trashQuerySchema } from "@/features/trash";
import { TrashFilters } from "@/features/trash/ui/TrashFilters";
import { hasTrashFilters, trashHref } from "@/features/trash/ui/trash-href";
import { TrashList } from "@/features/trash/ui/TrashList";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

// Restoring a material whose text was not fully read starts the job runner in its Server Action,
// which runs within this page's time limit (Next 16).
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("trash");
  return { title: t("title") };
}

export default async function SampahPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations("trash");
  const user = await requireAllowedUser();
  const query = trashQuerySchema.parse(await searchParams);
  const filtered = hasTrashFilters(query);
  // Under runAsUser so RLS applies on top of the owner filter inside the read model.
  const list = await runAsUser(getDb(), user.userId, (tx) =>
    getTrashPage(tx, { ownerId: user.userId, now: new Date(), query }),
  );
  const first = (list.page - 1) * TRASH_PAGE_SIZE;

  return (
    <PageContainer>
      <PageHeader title={t("heading")} description={t("description")} />
      <div className="flex min-w-0 flex-col gap-4">
        {list.trashed > 0 && (
          <TrashFilters
            key={trashHref(query)}
            query={query}
            total={list.trashed}
            matching={filtered ? list.total : undefined}
          />
        )}
        <TrashList entries={list.entries} filtered={filtered && list.trashed > 0} />
        {list.total > 0 && (
          <Pagination
            label={t("pagination.label")}
            page={list.page}
            pageCount={list.pageCount}
            href={(page) => trashHref(query, { page })}
            summary={t("pagination.showing", {
              first: first + 1,
              last: first + list.entries.length,
              total: list.total,
            })}
          />
        )}
      </div>
    </PageContainer>
  );
}
