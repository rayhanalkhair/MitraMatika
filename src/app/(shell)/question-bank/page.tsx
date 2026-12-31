import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Plus } from "lucide-react";
import { BankList } from "@/features/bank/ui/BankList";
import {
  BANK_PAGE_SIZE,
  bankQuerySchema,
  getBankCount,
  getBankList,
} from "@/features/bank";
import { BankFilters } from "@/features/bank/ui/BankFilters";
import { Pagination } from "@/components/ui/pagination";
import { BANK_PATH, bankHref, hasActiveFilters } from "@/features/bank/ui/bank-href";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { parseView, viewCookieName } from "@/components/ui/view-mode";
import { ViewSwitch } from "@/components/ui/view-switch";
import { requireAllowedUser } from "@/features/auth";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("bank");
  return { title: t("heading") };
}

export default async function BankSoalPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations("bank");
  const user = await requireAllowedUser();
  // A bad or unknown param falls back to its default; the page never errors on a hand-edited link.
  const query = bankQuerySchema.parse(await searchParams);
  const filtered = hasActiveFilters(query);
  const view = parseView((await cookies()).get(viewCookieName("bank"))?.value);
  // Under runAsUser so RLS applies on top of the owner filter inside the read model.
  const { list, bankTotal } = await runAsUser(getDb(), user.userId, async (tx) => {
    const list = await getBankList(tx, { ownerId: user.userId, query });
    // Unfiltered, the list total is the whole bank; only a filter needs its own count.
    const bankTotal = filtered
      ? await getBankCount(tx, { ownerId: user.userId })
      : list.total;
    return { list, bankTotal };
  });

  return (
    <PageContainer>
      <PageHeader
        title={t("heading")}
        description={t("subtitle")}
        actions={
          bankTotal > 0 ? (
            <Link
              href="/generate"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary-hover"
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("create")}
            </Link>
          ) : null
        }
      />
      <div className="flex min-w-0 flex-col gap-6">
        {bankTotal > 0 && (
          <BankFilters
            key={bankHref(query)}
            query={query}
            facets={list.facets}
            total={bankTotal}
            matching={filtered ? list.total : undefined}
            actions={<ViewSwitch page="bank" view={view} />}
          />
        )}
        <BankList
          items={list.items}
          bankTotal={bankTotal}
          view={view}
          resetHref={BANK_PATH}
        />
        {list.total > 0 && (
          <Pagination
            label={t("pagination.label")}
            page={list.page}
            pageCount={list.pageCount}
            href={(page) => bankHref(query, { page })}
            summary={t("pagination.showing", {
              first: (list.page - 1) * BANK_PAGE_SIZE + 1,
              last: (list.page - 1) * BANK_PAGE_SIZE + list.items.length,
              total: list.total,
            })}
          />
        )}
      </div>
    </PageContainer>
  );
}
