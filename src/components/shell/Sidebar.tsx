import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { allNavItems } from "./nav-config";
import { NavItem } from "./NavItem";
import { useSidebar } from "./sidebar-context";

export function Sidebar() {
  const t = useTranslations("shell");
  const { state } = useSidebar();
  const hidden = state === "hidden";
  const compact = state !== "full";
  // A group with nothing in it (no section is "coming soon" today) is not shown.
  const groups = [
    { id: "main", label: t("groupMain") },
    { id: "soon", label: t("groupSoon") },
  ].filter((group) =>
    allNavItems.some((item) => item.href !== "/more" && item.group === group.id),
  );
  const fades = cn(
    "transition-opacity duration-200 motion-reduce:transition-none",
    compact && "opacity-0",
  );
  // One menu for every state, so that its width can move between them: the icons keep their place
  // and the names fade. Hidden, it has no width and nothing in it can be reached.
  return (
    <nav
      aria-label={t("sidebarNavLabel")}
      aria-hidden={hidden || undefined}
      inert={hidden}
      data-state={state}
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col overflow-hidden border-sidebar-border bg-sidebar transition-[width,visibility] duration-300 ease-in-out motion-reduce:transition-none md:flex",
        hidden ? "invisible w-0" : "border-r",
        state === "icons" && "w-16",
        state === "full" && "w-72",
      )}
    >
      {/* As tall as the top bar beside it, with the same line under it. */}
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-sidebar-border pl-3.5">
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary font-heading text-lg font-bold text-primary-foreground"
        >
          M
        </span>
        <span
          className={cn(
            "font-heading text-lg font-bold tracking-tight whitespace-nowrap",
            fades,
          )}
        >
          MitraMatika
        </span>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto p-2 pt-4">
        {groups.map((group) => (
          <div key={group.id} className="mb-3 flex flex-col gap-1">
            <p
              id={`sidebar-group-${group.id}`}
              className={cn(
                "px-3.5 pb-1 font-heading text-sm font-semibold whitespace-nowrap text-muted-foreground",
                fades,
              )}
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
      </div>
    </nav>
  );
}
