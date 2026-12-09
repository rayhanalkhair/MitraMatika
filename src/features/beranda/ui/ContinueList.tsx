import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { PendingItem, RunningItem } from "@/features/beranda/service/dashboard";

function runningLine(
  item: RunningItem,
  t: ReturnType<typeof useTranslations<"beranda">>,
) {
  if (item.jobStatus === "deferred") return t("continue.deferred");
  if (item.jobStatus === "queued") return t("continue.queued");
  // `done` counts questions only for a request written in several batches.
  const progress = item.progress;
  return progress?.batches
    ? t("continue.running", { done: progress.done, total: progress.total })
    : t("continue.runningPlain");
}

function pendingLine(
  item: PendingItem,
  t: ReturnType<typeof useTranslations<"beranda">>,
) {
  return item.undecided > 0
    ? t("continue.undecided", { undecided: item.undecided, total: item.total })
    : t("continue.ready", { count: item.readyToSave });
}

// "Lanjutkan": requests still being written first, then those waiting for decisions. One line
// each, to the request's page.
export function ContinueList({
  running,
  pending,
}: {
  running: RunningItem[];
  pending: PendingItem[];
}) {
  const t = useTranslations("beranda");
  const format = useFormatter();
  if (running.length === 0 && pending.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("continue.empty")}</p>;
  }
  const rows = [
    ...running.map((item) => ({ item, line: runningLine(item, t) })),
    ...pending.map((item) => ({ item, line: pendingLine(item, t) })),
  ];
  return (
    <ul className="flex min-w-0 flex-col divide-y rounded-lg border bg-card shadow-card">
      {rows.map(({ item, line }) => (
        <li key={item.requestId}>
          <Link
            href={`/generate/${item.requestId}`}
            className="flex min-h-11 min-w-0 items-center gap-3 px-4 py-3 transition-colors duration-150 hover:bg-accent/40"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2">
              <span className="min-w-0 font-medium break-words">
                {item.topicTitle ?? t("unknownTopic")}
              </span>
              <span className="text-sm text-muted-foreground">
                {format.dateTime(new Date(item.createdAt), {
                  day: "numeric",
                  month: "short",
                })}
                {" · "}
                {line}
              </span>
            </span>
            <ChevronRight
              aria-hidden="true"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
