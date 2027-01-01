import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { PageContainer } from "@/components/shell/PageContainer";
import { PageHeader } from "@/components/shell/PageHeader";
import { TabLinks } from "@/components/ui/tab-links";
import { loadAccountSettings, requireAllowedUser } from "@/features/auth";
import {
  AccountCard,
  AccountCardUnavailable,
  AnswerDefaultsCard,
  AnswerDefaultsCardUnavailable,
  DeleteAccountDialog,
  LanguageSwitch,
  loadAnswerDefaults,
} from "@/features/settings";
import {
  listTemplates,
  TemplateCard,
  TemplateCardUnavailable,
  type TemplateDb,
  type TemplateView,
} from "@/features/templates";
import { runAsUser } from "@/lib/db/client";
import { safeErrorSummary } from "@/lib/db/error-summary";
import { getDb } from "@/lib/db/runtime";
import { logger } from "@/lib/logger";

// Under RLS as the signed-in teacher; trashed templates are not listed. A failed read must not take
// the whole page down (account, language and sign-out stay usable): the card says so instead.
async function loadTemplates(userId: string): Promise<TemplateView[] | null> {
  try {
    return await runAsUser(getDb(), userId, (tx) =>
      listTemplates(tx as unknown as TemplateDb, userId),
    );
  } catch (error) {
    logger.error(
      { module: "templates", err: safeErrorSummary(error) },
      "templates: could not list the templates",
    );
    return null;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("heading") };
}

const TABS = ["account", "templates", "answers", "language", "delete"] as const;
type Tab = (typeof TABS)[number];
const tabSchema = z.enum(TABS).catch("account");

async function accountTab({ userId }: { userId: string }) {
  const account = await loadAccountSettings(userId);
  return account ? <AccountCard account={account} /> : <AccountCardUnavailable />;
}

async function templatesTab({ userId }: { userId: string }) {
  const templates = await loadTemplates(userId);
  return templates ? <TemplateCard templates={templates} /> : <TemplateCardUnavailable />;
}

async function answersTab({ userId }: { userId: string }) {
  const rules = await loadAnswerDefaults(userId);
  return rules ? <AnswerDefaultsCard rules={rules} /> : <AnswerDefaultsCardUnavailable />;
}

async function deleteTab({ userId }: { userId: string }) {
  const account = await loadAccountSettings(userId);
  return account ? (
    <DeleteAccountDialog email={account.email} hasPassword={account.hasPassword} />
  ) : (
    <AccountCardUnavailable />
  );
}

export default async function PengaturanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getTranslations("settings");
  const user = await requireAllowedUser();
  const tab = tabSchema.parse((await searchParams).tab);
  const labels: Record<Tab, string> = {
    account: t("account.heading"),
    templates: t("templates.heading"),
    answers: t("answers.heading"),
    language: t("language.heading"),
    delete: t("tabs.delete"),
  };
  return (
    <PageContainer>
      <PageHeader title={t("heading")} />
      <div className="flex min-w-0 flex-col gap-4 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:items-start lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-6">
        <TabLinks
          label={t("tabs.label")}
          orientation="vertical"
          tabs={TABS.map((value) => ({
            href: `/settings?tab=${value}`,
            label: labels[value],
            current: value === tab,
          }))}
        />
        <div className="min-w-0">
          {tab === "account" && (await accountTab({ userId: user.userId }))}
          {tab === "templates" && (await templatesTab({ userId: user.userId }))}
          {tab === "answers" && (await answersTab({ userId: user.userId }))}
          {tab === "language" && <LanguageSwitch />}
          {tab === "delete" && (await deleteTab({ userId: user.userId }))}
        </div>
      </div>
    </PageContainer>
  );
}
