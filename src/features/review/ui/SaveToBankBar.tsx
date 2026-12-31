"use client";

import { useTranslations } from "next-intl";
import { Archive } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useReviewToasts } from "./ReviewToasts";
import { useBankApproved } from "./use-bank-approved";

const buttonClass =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-card transition-colors duration-150 hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground sm:px-4";

// One row: the approved count sits inside the save button, "Setujui semua yang
// lolos" next to it. The result of a save arrives as a toast with the next steps.
export function SaveToBankBar({
  requestId,
  readyCount,
  approveAll,
}: {
  requestId: string;
  // Approved and not yet in the bank.
  readyCount: number;
  approveAll?: ReactNode;
}) {
  const t = useTranslations("review.bank");
  const bank = useBankApproved(requestId);
  const toasts = useReviewToasts();

  // Local flag so the button changes on the click itself, not on the next render of the mutation.
  const [saving, setSaving] = useState(false);
  const busy = saving || bank.pending;

  const onSave = async () => {
    setSaving(true);
    try {
      const outcome = await bank.save();
      if (outcome.ok) {
        toasts.add({
          title:
            outcome.saved > 0 ? t("saved", { count: outcome.saved }) : t("nothingNew"),
          timeout: 10_000,
          data: {
            links: [
              { href: "/question-bank", label: t("open") },
              { href: "/assessment-builder", label: t("compose") },
            ],
          },
        });
      } else {
        toasts.add({
          title:
            outcome.reason === "signed_out" ? t("errors.signedOut") : t("errors.generic"),
          type: "error",
          priority: "high",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    // In normal flow and sticky, never fixed (offset above the mobile bottom nav): it rests under
    // the last card and the list reserves bottom space, so it cannot cover content (B-003). Only the
    // buttons are drawn, and only they take clicks.
    <div
      data-save-bar=""
      className="pointer-events-none sticky bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom))] z-10 flex min-w-0 items-center justify-end gap-2 py-1 *:pointer-events-auto md:bottom-0"
    >
      <button
        type="button"
        disabled={readyCount === 0 || busy}
        onClick={() => void onSave()}
        className={buttonClass}
      >
        <Archive aria-hidden="true" className="hidden size-4 shrink-0 sm:block" />
        {busy ? (
          t("saving")
        ) : readyCount > 0 ? (
          <>
            <span className="sm:hidden">
              {t.rich("saveShort", {
                count: readyCount,
                wide: (chunks) => <span className="sr-only">{chunks}</span>,
              })}
            </span>
            <span className="hidden sm:inline">
              {t("saveCount", { count: readyCount })}
            </span>
          </>
        ) : (
          t("save")
        )}
      </button>
      {approveAll}
    </div>
  );
}
