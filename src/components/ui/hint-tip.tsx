"use client";

import { CSPProvider } from "@base-ui/react/csp-provider";
import { Popover } from "@base-ui/react/popover";
import { CircleQuestionMark } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

/** A "?" beside a label; click or tap shows the explanation. */
export function HintTip({ label, children }: { label: string; children: ReactNode }) {
  const t = useTranslations("common");
  return (
    <Popover.Root>
      {/* The negative margin keeps the 44 px target from making the label's line taller. */}
      <Popover.Trigger
        type="button"
        aria-label={t("hintLabel", { label })}
        className="-my-2.5 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-popup-open:text-primary"
      >
        <CircleQuestionMark aria-hidden="true" className="size-4" />
      </Popover.Trigger>
      <CSPProvider disableStyleElements>
        <Popover.Portal>
          <Popover.Positioner sideOffset={4} collisionPadding={8} className="z-50">
            <Popover.Popup
              aria-label={label}
              className="max-w-[min(20rem,var(--available-width))] rounded-lg border border-border bg-popover p-3 text-sm font-normal text-popover-foreground shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {children}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </CSPProvider>
    </Popover.Root>
  );
}
