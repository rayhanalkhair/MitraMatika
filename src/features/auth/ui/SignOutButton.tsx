"use client";

import { useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { RailTooltip } from "@/components/shell/RailTooltip";
import { signOutAction } from "@/features/auth/actions/actions";
import { cn } from "@/lib/utils";

export function SignOutButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const t = useTranslations("auth");
  const name = t("signOut");
  const button = (
    <button
      type="submit"
      aria-label={iconOnly ? name : undefined}
      className={cn(
        "flex min-h-11 items-center rounded-lg text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground",
        iconOnly ? "size-11 justify-center" : "w-full gap-3 px-3 py-2",
      )}
    >
      <LogOut className="size-5 shrink-0" aria-hidden="true" />
      {iconOnly ? null : <span>{name}</span>}
    </button>
  );
  return (
    <form action={signOutAction}>
      {iconOnly ? <RailTooltip name={name}>{button}</RailTooltip> : button}
    </form>
  );
}
