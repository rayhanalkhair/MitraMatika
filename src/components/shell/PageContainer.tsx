import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// The content frame every page sits in: as wide as the window, with 16 px gutters on mobile and
// 32 px from `sm`. It adds no landmark; AppShell owns <main>.
export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("w-full min-w-0 px-4 py-6 sm:px-8", className)}>{children}</div>
  );
}
