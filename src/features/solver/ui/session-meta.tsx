import { useTranslations } from "next-intl";
import { Camera, Keyboard } from "lucide-react";
import { isPassed } from "@/features/review/ui/status-meta";
import { VerificationBadge } from "@/features/review/ui/VerificationBadge";
import type { RecentSession } from "../service/sessions";

const STATUS_KEYS: Record<string, "reading" | "confirm" | "solving" | "solved"> = {
  extracting: "reading",
  needs_confirmation: "confirm",
  ready: "solving",
  solved: "solved",
};

export const sessionHref = (id: string) => `/solve/${id}`;

/** How the problem was sent: an icon, with its name shown or only read out. */
export function SessionKind({
  inputKind,
  hideName = false,
}: {
  inputKind: RecentSession["inputKind"];
  hideName?: boolean;
}) {
  const t = useTranslations("solve.recent");
  const typed = inputKind === "text";
  const Icon = typed ? Keyboard : Camera;
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 align-middle">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className={hideName ? "sr-only" : undefined}>
        {typed ? t("typed") : t("photo")}
      </span>
    </span>
  );
}

/** Where the problem stands; an answer that did not pass its checks says so instead. */
export function SessionStatusText({ session }: { session: RecentSession }) {
  const t = useTranslations("solve.recent.statuses");
  const { status, verificationStatus } = session;
  if (status === "solved" && verificationStatus && !isPassed(verificationStatus)) {
    return <VerificationBadge status={verificationStatus} variant="card" />;
  }
  return <span>{t(STATUS_KEYS[status] ?? "failed")}</span>;
}
