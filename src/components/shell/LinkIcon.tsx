"use client";

import { LoaderCircle, type LucideIcon } from "lucide-react";
import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

/**
 * The icon of a link, inside its `<Link>`. When the page is slow to come it gives way to a spinner,
 * late enough that a fast page never shows one.
 */
export function LinkIcon({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  const { pending } = useLinkStatus();
  return (
    <span className="relative flex shrink-0">
      <Icon
        aria-hidden="true"
        className={cn("size-5", className, pending && "motion-wait-out")}
      />
      {pending && (
        <span className="motion-wait-in absolute inset-0 flex items-center justify-center text-primary">
          <LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />
        </span>
      )}
    </span>
  );
}
