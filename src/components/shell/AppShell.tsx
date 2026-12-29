"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BottomNav } from "./BottomNav";
import { Sidebar } from "./Sidebar";
import { SIDEBAR_SHOW_ID, SIDEBAR_TOGGLE_ID, SidebarContext } from "./sidebar-context";
import { sidebarCookie, type SidebarState } from "./sidebar-state";
import { TopBar } from "./TopBar";

export function AppShell({
  children,
  user,
  sidebar = "full",
}: {
  children: ReactNode;
  user: { name: string | null; email: string };
  sidebar?: SidebarState;
}) {
  const t = useTranslations("shell");
  const [state, setState] = useState(sidebar);
  // Set by a switch, so nothing takes focus on the first paint.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (focusNext.current) document.getElementById(focusNext.current)?.focus();
    focusNext.current = null;
  }, [state]);
  const remember = (next: SidebarState) => {
    focusNext.current = next === "hidden" ? SIDEBAR_SHOW_ID : SIDEBAR_TOGGLE_ID;
    const secure = window.location.protocol === "https:";
    document.cookie = sidebarCookie(next, { secure });
    setState(next);
  };
  return (
    <SidebarContext value={{ state, setState: remember }}>
      <div className="flex min-h-dvh">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:shadow-sm focus:ring-2 focus:ring-ring"
        >
          {t("skipToContent")}
        </a>
        <Sidebar user={user} />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar user={user} />
          <main
            id="main-content"
            tabIndex={-1}
            className="min-w-0 flex-1 pb-[calc(var(--bottom-nav-h)+0.5rem+env(safe-area-inset-bottom))] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:pb-0"
          >
            {children}
          </main>
        </div>
        <BottomNav />
      </div>
    </SidebarContext>
  );
}
