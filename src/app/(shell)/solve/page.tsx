import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { requireAllowedUser } from "@/features/auth";
import { visionReadsLeft } from "@/features/materials";
import { listRecentSessions, solvesLeft, type SolverDb } from "@/features/solver";
import { RecentSessions } from "@/features/solver/ui/RecentSessions";
import { SolverInput } from "@/features/solver/ui/SolverInput";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

// Solving a typed problem schedules the job runner in its Server Action, which runs within this
// page's time limit (Next 16: a Server Action runs within its page's maxDuration).
export const maxDuration = 300;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.selesaikan") };
}

export default async function SelesaikanPage() {
  const t = await getTranslations("solve");
  const user = await requireAllowedUser();
  // Under runAsUser so RLS applies on top of the owner filter inside each read.
  const { recent, left, visionLeft } = await runAsUser(
    getDb(),
    user.userId,
    async (tx) => {
      const db = tx as unknown as SolverDb;
      return {
        recent: await listRecentSessions(db, { ownerId: user.userId }),
        left: await solvesLeft(db, { ownerId: user.userId, now: new Date() }),
        visionLeft: await visionReadsLeft(tx, {
          ownerId: user.userId,
          now: new Date(),
        }),
      };
    },
  );
  return (
    <PageContainer>
      <PageHeader title={t("title")} description={t("description")} />
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <SolverInput solvesLeft={left} visionLeft={visionLeft} />
        <RecentSessions sessions={recent} />
      </div>
    </PageContainer>
  );
}
