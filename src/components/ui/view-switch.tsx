"use client";

import { LayoutGrid, List } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { rememberView, type ViewMode, type ViewPage } from "./view-mode";

const VIEWS = [
  { view: "card", icon: LayoutGrid },
  { view: "list", icon: List },
] as const;

/** Two buttons, cards or list. The page reads the choice with `parseView` on the server. */
export function ViewSwitch({ page, view }: { page: ViewPage; view: ViewMode }) {
  const t = useTranslations("common.view");
  const router = useRouter();

  return (
    <div role="group" aria-label={t("label")} className="flex gap-1">
      {VIEWS.map(({ view: option, icon: Icon }) => (
        <button
          key={option}
          type="button"
          aria-label={t(option)}
          aria-pressed={option === view}
          title={t(option)}
          onClick={() => {
            rememberView(page, option);
            router.refresh();
          }}
          className={cn(
            "inline-flex size-11 cursor-pointer items-center justify-center rounded-lg border bg-card text-foreground transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            option === view && "border-primary bg-accent text-primary",
          )}
        >
          <Icon aria-hidden="true" className="size-5" />
        </button>
      ))}
    </div>
  );
}
