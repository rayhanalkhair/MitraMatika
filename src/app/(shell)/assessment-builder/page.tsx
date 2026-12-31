import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getTranslations } from "next-intl/server";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { Pagination } from "@/components/ui/pagination";
import { parseView, viewCookieName } from "@/components/ui/view-mode";
import { ViewSwitch } from "@/components/ui/view-switch";
import {
  ASSESSMENT_PAGE_SIZE,
  assessmentQuerySchema,
  listAssessments,
  type AssessmentDb,
  type AssessmentQuery,
} from "@/features/assessments";
import { AssessmentFilters } from "@/features/assessments/ui/AssessmentFilters";
import { AssessmentList } from "@/features/assessments/ui/AssessmentList";
import { CreateAssessment } from "@/features/assessments/ui/CreateAssessment";
import {
  assessmentsHref,
  hasAssessmentFilters,
} from "@/features/assessments/ui/list-href";
import { requireAllowedUser } from "@/features/auth";
import { listTemplates } from "@/features/templates";
import { runAsUser } from "@/lib/db/client";
import { safeErrorSummary } from "@/lib/db/error-summary";
import { getDb } from "@/lib/db/runtime";
import { logger } from "@/lib/logger";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.penyusunAsesmen") };
}

// Under RLS as the signed-in teacher. A failed read says so on the page instead of erroring it.
async function load(userId: string, query: AssessmentQuery) {
  const filtered = hasAssessmentFilters(query);
  try {
    return await runAsUser(getDb(), userId, async (tx) => {
      const db = tx as unknown as AssessmentDb;
      const list = await listAssessments(db, userId, query);
      // Unfiltered, the list total is everything; only a filter needs its own count.
      const all = filtered
        ? (await listAssessments(db, userId, assessmentQuerySchema.parse({}))).total
        : list.total;
      const templates = await listTemplates(tx, userId);
      return { list, all, templates };
    });
  } catch (error) {
    logger.error(
      { module: "assessments", err: safeErrorSummary(error) },
      "assessments: could not list the assessments",
    );
    return null;
  }
}

export default async function PenyusunAsesmenPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations();
  const user = await requireAllowedUser();
  const query = assessmentQuerySchema.parse(await searchParams);
  const filtered = hasAssessmentFilters(query);
  const view = parseView((await cookies()).get(viewCookieName("assessments"))?.value);
  const loaded = await load(user.userId, query);
  const create = loaded && (
    <CreateAssessment
      templates={loaded.templates.map(({ id, name, isDefault }) => ({
        id,
        name,
        isDefault,
      }))}
    />
  );

  return (
    <PageContainer>
      <PageHeader
        title={t("nav.penyusunAsesmen")}
        description={t("assessments.list.description")}
        actions={loaded?.all === 0 && create}
      />
      {loaded ? (
        <div className="flex min-w-0 flex-col gap-6">
          {loaded.all > 0 && (
            <AssessmentFilters
              query={query}
              total={loaded.all}
              matching={filtered ? loaded.list.total : undefined}
              actions={
                <>
                  <ViewSwitch page="assessments" view={view} />
                  {create}
                </>
              }
            />
          )}
          <AssessmentList items={loaded.list.items} view={view} filtered={filtered} />
          {loaded.list.total > 0 && (
            <Pagination
              label={t("assessments.list.pagination.label")}
              page={loaded.list.page}
              pageCount={loaded.list.pageCount}
              href={(page) => assessmentsHref(query, { page })}
              summary={t("assessments.list.pagination.showing", {
                first: (loaded.list.page - 1) * ASSESSMENT_PAGE_SIZE + 1,
                last:
                  (loaded.list.page - 1) * ASSESSMENT_PAGE_SIZE +
                  loaded.list.items.length,
                total: loaded.list.total,
              })}
            />
          )}
        </div>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          {t("assessments.list.loadFailed")}
        </p>
      )}
    </PageContainer>
  );
}
