import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { SignOutButton } from "@/features/auth/ui/SignOutButton";
import { AccountMenu } from "./AccountMenu";
import { useSidebar } from "./sidebar-context";
import type { SidebarState } from "./sidebar-state";

// One button for the whole cycle: the name says what the next press does.
const NEXT = {
  full: { state: "icons", label: "collapseMenu" },
  icons: { state: "hidden", label: "hideMenu" },
  hidden: { state: "full", label: "showMenu" },
} as const satisfies Record<SidebarState, { state: SidebarState; label: string }>;

export function TopBar({ user }: { user: { name: string | null; email: string } }) {
  const t = useTranslations("shell");
  const { state, setState } = useSidebar();
  const next = NEXT[state];
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4 md:sticky md:top-0 md:z-20 md:h-16 md:px-8">
      <button
        type="button"
        aria-label={t(next.label)}
        onClick={() => {
          setState(next.state);
        }}
        className="-ml-2 hidden size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground md:inline-flex"
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary font-heading text-base font-bold text-primary-foreground md:hidden"
      >
        M
      </span>
      <span className="font-heading text-base font-bold tracking-tight md:hidden">
        MitraMatika
      </span>
      <p className="hidden min-w-0 truncate text-sm font-medium text-muted-foreground md:block">
        {t("curriculumContext")}
      </p>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {/* The menu needs scripts; phones also sign out from Lainnya. */}
        <noscript>
          <div className="hidden md:block">
            <SignOutButton />
          </div>
        </noscript>
        <AccountMenu user={user} />
      </div>
    </header>
  );
}
