import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { AiStatusLine } from "@/features/beranda/ui/AiStatusLine";
import { aiNotice } from "@/features/beranda";
import { dailyQuestionRemainder } from "@/features/generation";
import { logger } from "@/lib/logger";
import { ContinueList } from "@/features/beranda/ui/ContinueList";
import { FirstRun } from "@/features/beranda/ui/FirstRun";
import { QuickAction } from "@/features/beranda/ui/QuickAction";
import { RecentAssessments } from "@/features/beranda/ui/RecentAssessments";
import { getDashboard, getRecentAssessments } from "@/features/beranda";
import { requireAllowedUser } from "@/features/auth";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  return { title: t("nav.beranda") };
}

// What is left of today's questions, for the low-remainder line. A failure only hides the line.
async function loadQuota(
  userId: string,
): Promise<{ limit: number; remaining: number } | null> {
  try {
    const { limit, remaining } = await dailyQuestionRemainder(
      getDb(),
      userId,
      new Date(),
    );
    return { limit, remaining };
  } catch (error) {
    logger.error(
      { module: "beranda", err: error instanceof Error ? error.name : "unknown" },
      "beranda: could not read the daily remainder",
    );
    return null;
  }
}

export default async function BerandaPage() {
  const t = await getTranslations();
  const user = await requireAllowedUser();
  // Under runAsUser so RLS applies on top of the owner filter inside the read model.
  const [{ dashboard, recent }, quota] = await Promise.all([
    runAsUser(getDb(), user.userId, async (tx) => ({
      dashboard: await getDashboard(tx, { ownerId: user.userId }),
      recent: await getRecentAssessments(tx, { ownerId: user.userId }),
    })),
    loadQuota(user.userId),
  ]);
  // Only a problem or a low remainder earns a line about the AI.
  const notice = aiNotice(dashboard.running, quota);
  // The first word of the session name; without a name a neutral greeting, never the email.
  const firstName = user.displayName?.trim().split(/\s+/)[0];

  return (
    <PageContainer>
      <PageHeader
        title={
          firstName
            ? t("beranda.greeting", { name: firstName })
            : t("beranda.greetingNeutral")
        }
        status={notice ? <AiStatusLine notice={notice} /> : undefined}
      />
      <div className="flex min-w-0 flex-col gap-8">
        {dashboard.hasActivity ? (
          <section
            aria-labelledby="continue-heading"
            className="flex min-w-0 flex-col gap-3"
          >
            <h2 id="continue-heading" className="font-heading text-lg font-bold">
              {t("beranda.continue.heading")}
            </h2>
            <ContinueList running={dashboard.running} pending={dashboard.pending} />
            <QuickAction first={false} />
          </section>
        ) : (
          <FirstRun />
        )}
        {(dashboard.hasActivity || recent.length > 0) && (
          <section className="flex min-w-0 flex-col gap-3">
            <h2 className="font-heading text-lg font-bold">
              {t("beranda.recent.heading")}
            </h2>
            <RecentAssessments items={recent} />
          </section>
        )}
      </div>
    </PageContainer>
  );
}
