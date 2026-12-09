"use client";

import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { useState } from "react";

const STORAGE_KEY = "mitramatika.review.standingNotice.dismissed";

function readDismissed(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/**
 * The one review-before-use line that replaces a "verified" badge on every card (design 2.2,
 * pattern 3). Shown until the teacher dismisses it; the choice is kept in this browser only.
 */
export function StandingNotice() {
  const t = useTranslations("review");
  // Only rendered once the list has loaded on the client, so reading storage here is safe.
  const [dismissed, setDismissed] = useState(readDismissed);
  if (dismissed) return null;
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-accent/60 py-1 pr-1 pl-3">
      <p className="text-sm font-medium text-secondary-foreground">{t("standingLine")}</p>
      <button
        type="button"
        aria-label={t("standingDismiss")}
        onClick={() => {
          setDismissed(true);
          try {
            window.localStorage.setItem(STORAGE_KEY, "1");
          } catch {
            // Private mode or storage off: hidden for this visit only.
          }
        }}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
