"use client";

import { Tooltip } from "@base-ui/react/tooltip";
import type { ReactElement } from "react";

/** The name of an icon-only control on the rail, shown on hover and keyboard focus. */
export function RailTooltip({
  name,
  disabled = false,
  children,
}: {
  name: string;
  /** The name is already shown. */
  disabled?: boolean;
  children: ReactElement;
}) {
  return (
    <Tooltip.Root disabled={disabled}>
      <Tooltip.Trigger delay={200} render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
          <Tooltip.Popup
            data-testid="nav-tooltip"
            className="motion-fade rounded-md border border-border bg-card px-2.5 py-1.5 text-sm font-medium whitespace-nowrap text-foreground shadow-sm"
          >
            {name}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
