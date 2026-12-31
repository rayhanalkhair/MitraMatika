"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import { CircleQuestionMark } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";

/** A "?" beside a label; the explanation shows on hover, keyboard focus or tap. */
export function HintTip({ label, children }: { label: string; children: ReactNode }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <Tooltip.Root open={open} onOpenChange={setOpen}>
      {/* The negative margin keeps the 44 px target from making the label's line taller. */}
      <Tooltip.Trigger
        type="button"
        delay={0}
        closeOnClick={false}
        // A touch screen has no hover, so the tap itself shows the text.
        onClick={() => {
          setOpen(true);
        }}
        aria-label={t("hintLabel", { label })}
        aria-describedby={id}
        className="-my-2.5 inline-flex size-11 shrink-0 cursor-default items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-popup-open:text-primary"
      >
        <CircleQuestionMark aria-hidden="true" className="size-4" />
      </Tooltip.Trigger>
      {/* The description must exist before the popup does, so a screen reader reads it on focus. */}
      {!open && (
        <span id={id} hidden>
          {children}
        </span>
      )}
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={4} collisionPadding={8} className="z-50">
          <Tooltip.Popup
            id={open ? id : undefined}
            role="tooltip"
            className="motion-fade max-w-[min(20rem,var(--available-width))] rounded-lg border border-border bg-popover p-3 text-sm font-normal text-popover-foreground shadow-lg"
          >
            {children}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
