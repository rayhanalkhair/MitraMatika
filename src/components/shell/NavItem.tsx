"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isNavItemActive, type NavConfigItem } from "./nav-config";

export function NavItem({
  item,
  orientation,
  iconOnly = false,
}: {
  item: NavConfigItem;
  orientation: "vertical" | "horizontal";
  /** The icon rail: the name is read but not shown, and a tooltip shows it. */
  iconOnly?: boolean;
}) {
  const t = useTranslations("common");
  const tNav = useTranslations("nav");
  const pathname = usePathname();
  const active = isNavItemActive(pathname, item.href);
  const Icon = item.icon;
  const name = tNav(item.labelKey);
  const dot = orientation === "horizontal" || iconOnly;

  const link = (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex min-h-11 items-center px-3 py-2 text-sm font-medium transition-colors duration-150",
        orientation === "vertical"
          ? "w-full gap-2.5 rounded-lg px-2.5"
          : "min-w-11 flex-col gap-1 rounded-xl px-2 py-1.5 text-xs",
        iconOnly && "justify-center px-0",
        active
          ? "bg-accent font-semibold text-accent-foreground"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      <Icon
        className={cn("size-5 shrink-0", active && "text-primary")}
        aria-hidden="true"
      />
      <span className={iconOnly ? "sr-only" : "min-w-0 whitespace-nowrap"}>{name}</span>
      {item.comingSoon && dot && (
        <span className="absolute top-1 right-2 size-2.5 rounded-full bg-warning ring-2 ring-card">
          <span className="sr-only">{t("soonBadge")}</span>
        </span>
      )}
      {item.comingSoon && !dot && (
        <span className="ml-auto shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none font-medium whitespace-nowrap text-muted-foreground ring-1 ring-border">
          {t("soonBadge")}
        </span>
      )}
    </Link>
  );
  if (!iconOnly) return link;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger delay={200} render={link} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
          <Tooltip.Popup
            data-testid="nav-tooltip"
            className="rounded-md border border-border bg-card px-2.5 py-1.5 text-sm font-medium whitespace-nowrap text-foreground shadow-sm"
          >
            {name}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
