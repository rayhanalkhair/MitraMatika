import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { MathText } from "@/components/math/MathText";
import { card } from "@/features/materials/ui/styles";
import type { RecentSession } from "../service/sessions";
import { HISTORY_PATH } from "./history-href";
import { SessionKind, sessionHref, SessionStatusText } from "./session-meta";

/** The teacher's newest problems, one row each, with a link to all of them. */
export function RecentSessions({
  sessions,
  currentId,
}: {
  sessions: RecentSession[];
  currentId?: string;
}) {
  const t = useTranslations("solve.recent");
  return (
    <section aria-labelledby="recent-sessions" className={card}>
      <h2 id="recent-sessions" className="font-heading text-lg font-bold">
        {t("heading")}
      </h2>
      {sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <>
          <ul aria-labelledby="recent-sessions" className="flex min-w-0 flex-col">
            {sessions.map((session) => (
              <li key={session.id} className="min-w-0 border-b last:border-b-0">
                <Link
                  href={sessionHref(session.id)}
                  aria-current={session.id === currentId ? "page" : undefined}
                  className="flex min-h-11 min-w-0 items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:bg-accent"
                >
                  <SessionKind inputKind={session.inputKind} hideName />
                  <span className="min-w-0 flex-1 truncate">
                    <MathText
                      // One line: a display formula is set inline, and no break is kept.
                      text={(session.excerptMd || t("untitled")).replaceAll("$$", "$")}
                      className="whitespace-nowrap!"
                    />
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <SessionStatusText session={session} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={HISTORY_PATH}
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-md text-sm font-semibold text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {t("all")}
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </>
      )}
    </section>
  );
}
