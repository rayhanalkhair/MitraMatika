import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Trash2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Pagination } from "@/components/ui/pagination";
import { parseView, viewCookieName } from "@/components/ui/view-mode";
import { ViewSwitch } from "@/components/ui/view-switch";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { requireAllowedUser } from "@/features/auth";
import {
  countMaterials,
  listFolders,
  listMaterials,
  MATERIAL_PAGE_SIZE,
  materialQuerySchema,
  storageUsage,
  UploadButton,
  UploadDialog,
  type MaterialDb,
} from "@/features/materials";
import { FolderTree } from "@/features/materials/ui/FolderTree";
import { MaterialFilters } from "@/features/materials/ui/MaterialFilters";
import { MaterialList } from "@/features/materials/ui/MaterialList";
import { hasFilters, materialsHref } from "@/features/materials/ui/materials-href";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.materi") };
}

export default async function MateriPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations();
  const user = await requireAllowedUser();
  // A bad or unknown param falls back to its default; the page never errors on a hand-edited link.
  const asked = materialQuerySchema.parse(await searchParams);
  const view = parseView((await cookies()).get(viewCookieName("materials"))?.value);
  // Under runAsUser so RLS applies on top of the owner filter inside each read model.
  const { query, list, folders, usage, libraryTotal, folderTotal } = await runAsUser(
    getDb(),
    user.userId,
    async (rawTx) => {
      const tx = rawTx as unknown as MaterialDb;
      const ownerId = user.userId;
      const folders = await listFolders(tx, { ownerId });
      // A folder link that no longer leads anywhere (trashed meanwhile) shows every material.
      const found = folders.find((folder) => folder.id === asked.folder);
      const query = { ...asked, folder: found?.id };
      const list = await listMaterials(tx, { ownerId, query });
      const libraryTotal =
        found || hasFilters(query) ? await countMaterials(tx, { ownerId }) : list.total;
      return {
        query,
        list,
        folders,
        usage: await storageUsage(tx, { ownerId, now: new Date() }),
        libraryTotal,
        folderTotal: found ? found.materialCount : libraryTotal,
      };
    },
  );
  const current = folders.find((folder) => folder.id === query.folder);
  const parent = folders.find((folder) => folder.id === current?.parentId);
  const heading = current
    ? [parent?.name, current.name].filter(Boolean).join(" / ")
    : t("materials.folders.all");

  return (
    <PageContainer>
      <UploadDialog usedBytes={usage.usedBytes} folders={folders} folderId={query.folder}>
        <PageHeader
          title={t("nav.materi")}
          description={t("materials.library.description")}
          actions={libraryTotal === 0 ? <UploadButton /> : null}
        />
        <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[15rem_minmax(0,1fr)] xl:gap-4">
          <aside className="min-w-0">
            <FolderTree folders={folders} query={query} />
          </aside>
          <section
            aria-labelledby="materials-list"
            className="flex min-w-0 flex-col gap-4"
          >
            <h2
              id="materials-list"
              className="font-heading text-lg font-semibold break-words"
            >
              {heading}
            </h2>
            {libraryTotal > 0 && (
              <MaterialFilters
                query={query}
                years={list.years}
                total={folderTotal}
                matching={hasFilters(query) ? list.total : undefined}
                actions={
                  <>
                    <ViewSwitch page="materials" view={view} />
                    <UploadButton />
                  </>
                }
              />
            )}
            <MaterialList
              items={list.items}
              libraryTotal={libraryTotal}
              query={query}
              view={view}
            />
            {list.total > 0 && (
              <Pagination
                label={t("materials.library.pagination.label")}
                page={list.page}
                pageCount={list.pageCount}
                href={(page) => materialsHref(query, { page })}
                summary={t("materials.library.showing", {
                  first: (list.page - 1) * MATERIAL_PAGE_SIZE + 1,
                  last: (list.page - 1) * MATERIAL_PAGE_SIZE + list.items.length,
                  total: list.total,
                })}
              />
            )}
          </section>
        </div>
        <div className="mt-6">
          <Link
            href="/trash"
            className="inline-flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm font-semibold text-muted-foreground hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            {t("materials.library.openTrash")}
          </Link>
        </div>
      </UploadDialog>
    </PageContainer>
  );
}
