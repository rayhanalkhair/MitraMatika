import { Menu } from "lucide-react";
import { useTranslations } from "next-intl";
import { SignOutButton } from "@/features/auth/ui/SignOutButton";
import { AccountMenu } from "./AccountMenu";
import { SIDEBAR_SHOW_ID, useSidebar } from "./sidebar-context";
import { SidebarButton } from "./SidebarButton";

export function TopBar({ user }: { user: { name: string | null; email: string } }) {
  const t = useTranslations("shell");
  const { state, setState } = useSidebar();
  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-card px-4 md:h-16 md:px-8">
      {state === "hidden" ? (
        <SidebarButton
          id={SIDEBAR_SHOW_ID}
          label={t("showMenu")}
          icon={Menu}
          onClick={() => {
            setState("full");
          }}
          className="-ml-2 hidden md:inline-flex"
        />
      ) : null}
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
