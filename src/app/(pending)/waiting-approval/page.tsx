import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { loadAccountSettings, requireSignedInUser } from "@/features/auth";
import { WaitingApproval } from "@/features/auth/ui/WaitingApproval";
import { DeleteAccountDialog } from "@/features/settings";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("approval");
  return { title: t("title") };
}

// /waiting-approval: where every page sends a signed-in account whose email is not approved.
// Layouts do not re-run on client-side navigation, so the page checks too.
export default async function WaitingApprovalPage({
  searchParams,
}: {
  searchParams: Promise<{ checked?: string | string[] }>;
}) {
  const user = await requireSignedInUser();
  if (user.status === "allowed") redirect("/home");
  const account = await loadAccountSettings(user.userId);
  // "Cek lagi" comes back here with ?checked=1: say it was checked, and when (Jakarta time).
  const { checked } = await searchParams;
  const locale = await getLocale();
  const checkedAt =
    checked === "1"
      ? new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Jakarta",
        }).format(new Date())
      : undefined;
  return (
    <WaitingApproval
      email={user.email}
      checkedAt={checkedAt}
      deleteAccount={
        // Unknown (the read failed): ask for a password, the stricter rule.
        <DeleteAccountDialog
          variant="link"
          email={user.email}
          hasPassword={account?.hasPassword ?? true}
        />
      }
    />
  );
}
