import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { TabRow } from "./tab-row";

export interface TabLink {
  href: string;
  label: string;
  current: boolean;
  /** A decorative icon before the label. */
  icon?: ReactNode;
  /** A count after the label; none for 0. */
  badge?: number;
  /** Shown as a dot; these words are what a screen reader gets. */
  mark?: string;
}

/**
 * Tabs that are links, so the URL holds the tab. `vertical` is a column beside the page from `md`;
 * on a phone, and when horizontal, it is one row that scrolls in its own box.
 */
export function TabLinks({
  label,
  tabs,
  orientation = "horizontal",
}: {
  label: string;
  tabs: readonly TabLink[];
  orientation?: "horizontal" | "vertical";
}) {
  const vertical = orientation === "vertical";
  return (
    <nav aria-label={label} className="min-w-0">
      <TabRow
        current={tabs.find((tab) => tab.current)?.href}
        className={cn(
          "flex gap-1 overflow-x-auto border-b p-1",
          vertical && "md:flex-col md:overflow-visible md:border-b-0 md:p-0",
        )}
      >
        {tabs.map((tab) => (
          <li key={tab.href} className="shrink-0">
            <Link
              href={tab.href}
              aria-current={tab.current ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                tab.current ? "bg-accent text-primary" : "text-muted-foreground",
              )}
            >
              {tab.icon}
              {tab.label}{" "}
              {tab.badge ? (
                <span className="rounded-full bg-primary px-2 text-xs text-primary-foreground">
                  {tab.badge}
                </span>
              ) : null}
              {tab.mark !== undefined && (
                <>
                  <span aria-hidden="true" className="size-2 rounded-full bg-warning" />
                  <span className="sr-only">{tab.mark}</span>
                </>
              )}
            </Link>
          </li>
        ))}
      </TabRow>
    </nav>
  );
}
