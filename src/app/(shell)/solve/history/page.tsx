import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { Pagination } from "@/components/ui/pagination";
import { parseView, viewCookieName } from "@/components/ui/view-mode";
import { ViewSwitch } from "@/components/ui/view-switch";
import { requireAllowedUser } from "@/features/auth";
import { primaryButton } from "@/features/materials/ui/styles";
import {
  getSessionHistory,
  HISTORY_PAGE_SIZE,
  historyQuerySchema,
  type SolverDb,
} from "@/features/solver";
import { HistoryFilters } from "@/features/solver/ui/HistoryFilters";
import { hasHistoryFilters, historyHref } from "@/features/solver/ui/history-href";
import { HistoryList } from "@/features/solver/ui/HistoryList";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("solve.history");
  return { title: t("title") };
}

export default async function SolveHistoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations("solve");
  const user = await requireAllowedUser();
  const query = historyQuerySchema.parse(await searchParams);
  const filtered = hasHistoryFilters(query);
  const view = parseView((await cookies()).get(viewCookieName("history"))?.value);
  // Under runAsUser so RLS applies on top of the owner filter inside the read model.
  const { history, all } = await runAsUser(getDb(), user.userId, async (tx) => {
    const db = tx as unknown as SolverDb;
    const history = await getSessionHistory(db, { ownerId: user.userId, query });
    // Unfiltered, the list total is everything; only a filter needs its own count.
    const all = filtered
      ? (
          await getSessionHistory(db, {
            ownerId: user.userId,
            query: historyQuerySchema.parse({}),
          })
        ).total
      : history.total;
    return { history, all };
  });
  const first = (history.page - 1) * HISTORY_PAGE_SIZE;

  return (
    <PageContainer>
      <PageHeader title={t("history.title")} description={t("history.description")} />
      <div className="flex min-w-0 flex-col gap-6">
        {all > 0 && (
          <HistoryFilters
            query={query}
            total={all}
            matching={filtered ? history.total : undefined}
            actions={
              <>
                <ViewSwitch page="history" view={view} />
                <Link href="/solve" className={primaryButton}>
                  <Plus aria-hidden="true" className="size-4" />
                  {t("newProblem")}
                </Link>
              </>
            }
          />
        )}
        <HistoryList items={history.items} view={view} filtered={filtered} />
        {history.total > 0 && (
          <Pagination
            label={t("history.pagination.label")}
            page={history.page}
            pageCount={history.pageCount}
            href={(page) => historyHref(query, { page })}
            summary={t("history.pagination.showing", {
              first: first + 1,
              last: first + history.items.length,
              total: history.total,
            })}
          />
        )}
      </div>
    </PageContainer>
  );
}
