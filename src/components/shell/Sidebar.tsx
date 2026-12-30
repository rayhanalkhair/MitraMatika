import { EyeOff, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { allNavItems } from "./nav-config";
import { NavItem } from "./NavItem";
import { SIDEBAR_TOGGLE_ID, useSidebar } from "./sidebar-context";
import { SidebarButton } from "./SidebarButton";
import { UserCard } from "./UserCard";

export function Sidebar({ user }: { user: { name: string | null; email: string } }) {
  const t = useTranslations("shell");
  const { state, setState } = useSidebar();
  if (state === "hidden") return null;
  const compact = state === "icons";
  // A group with nothing in it (no section is "coming soon" today) is not shown.
  const groups = [
    { id: "main", label: t("groupMain") },
    { id: "soon", label: t("groupSoon") },
  ].filter((group) =>
    allNavItems.some((item) => item.href !== "/more" && item.group === group.id),
  );
  return (
    <nav
      aria-label={t("sidebarNavLabel")}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col gap-1 overflow-x-hidden overflow-y-auto border-r border-sidebar-border bg-sidebar transition-[width] duration-150 motion-reduce:transition-none md:flex",
        compact ? "w-16 p-2" : "w-72 p-3",
      )}
    >
      <div
        className={cn(
          "mb-4 flex items-center",
          compact ? "flex-col gap-1" : "gap-1 py-1",
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary font-heading text-lg font-bold text-primary-foreground"
        >
          M
        </span>
        {compact ? null : (
          <span className="ml-2 min-w-0 flex-1 truncate font-heading text-lg font-bold tracking-tight">
            MitraMatika
          </span>
        )}
        <SidebarButton
          id={SIDEBAR_TOGGLE_ID}
          label={compact ? t("expandMenu") : t("collapseMenu")}
          icon={compact ? PanelLeftOpen : PanelLeftClose}
          onClick={() => {
            setState(compact ? "full" : "icons");
          }}
        />
        <SidebarButton
          label={t("hideMenu")}
          icon={EyeOff}
          onClick={() => {
            setState("hidden");
          }}
        />
      </div>
      {groups.map((group) => (
        <div key={group.id} className="mb-3 flex flex-col gap-1">
          <p
            id={`sidebar-group-${group.id}`}
            className={
              compact
                ? "sr-only"
                : "px-2.5 pb-1 font-heading text-sm font-semibold text-muted-foreground"
            }
          >
            {group.label}
          </p>
          <ul
            aria-labelledby={`sidebar-group-${group.id}`}
            className="flex flex-col gap-1"
          >
            {allNavItems
              .filter((item) => item.href !== "/more" && item.group === group.id)
              .map((item) => (
                <li key={item.href}>
                  <NavItem item={item} orientation="vertical" iconOnly={compact} />
                </li>
              ))}
          </ul>
        </div>
      ))}
      <div className="mt-auto">
        <UserCard name={user.name} email={user.email} compact={compact} />
      </div>
    </nav>
  );
}
