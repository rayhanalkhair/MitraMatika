import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** An icon button that changes how the sidebar is shown. */
export function SidebarButton({
  id,
  label,
  icon: Icon,
  onClick,
  className,
}: {
  id?: string;
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      id={id}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
    </button>
  );
}
