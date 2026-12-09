import { useTranslations } from "next-intl";
import { Clock, Gauge } from "lucide-react";
import { StatusPill } from "@/components/ui/status-pill";
import type { AiNotice } from "../service/ai-status";

export function AiStatusLine({ notice }: { notice: AiNotice }) {
  const t = useTranslations("beranda.ai");
  const Icon = notice.kind === "waiting" ? Clock : Gauge;
  return (
    <StatusPill
      role="status"
      tone="warning"
      className="h-auto min-w-0 py-1.5 break-words"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      <span className="min-w-0">
        {notice.kind === "waiting"
          ? t("waiting")
          : t("low", { remaining: notice.remaining, limit: notice.limit })}
      </span>
    </StatusPill>
  );
}
