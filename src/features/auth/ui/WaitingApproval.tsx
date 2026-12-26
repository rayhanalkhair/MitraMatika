import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { linkClass, submitClass } from "@/components/forms/field-styles";
import { signOutAction } from "../actions/actions";
import { AuthCard } from "./AuthCard";
import { CheckedNote } from "./CheckedNote";

const secondaryClass =
  "inline-flex min-h-12 w-full items-center justify-center rounded-lg border border-border bg-card px-6 font-heading text-base font-semibold transition-colors duration-150 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * What a signed-in account sees while its email is not approved (ADR-0022): who it is, that the
 * admin was told, and the only things it may do: check again, sign out, delete the account
 * (`deleteAccount` is the settings feature's dialog, handed in by the page) and read the privacy
 * notice. Minimal chrome, no app shell.
 */
export function WaitingApproval({
  email,
  deleteAccount,
  checkedAt,
}: {
  email: string;
  deleteAccount: ReactNode;
  /** The time of a check the teacher just asked for ("Cek lagi"), already formatted; unset before. */
  checkedAt?: string;
}) {
  const t = useTranslations("approval");
  return (
    <AuthCard
      title={t("title")}
      description={t("body")}
      footer={
        <div className="flex flex-col items-center gap-2">
          <Link href="/privacy" className={linkClass}>
            {t("privacy")}
          </Link>
          {deleteAccount}
        </div>
      }
    >
      <p className="text-sm font-medium break-all">{t("account", { email })}</p>
      <p className="text-sm text-muted-foreground">{t("adminNotified")}</p>
      {checkedAt ? (
        <CheckedNote>{t("stillWaiting", { time: checkedAt })}</CheckedNote>
      ) : null}
      <div className="flex flex-col gap-3">
        {/* A plain anchor on purpose: a client-side Link can keep the router cache on this page
            after the approval, and the check must ask the server again. It returns to this page:
            an approved account is sent on to /home by the page, one still waiting gets the note
            above, so a check is never silent. */}
        <a href="/waiting-approval?checked=1" className={submitClass}>
          {t("recheck")}
        </a>
        <form action={signOutAction}>
          <button type="submit" className={secondaryClass}>
            {t("signOut")}
          </button>
        </form>
      </div>
    </AuthCard>
  );
}
