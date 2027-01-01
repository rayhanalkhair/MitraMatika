"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** The list of TabLinks. Where it is too narrow for every tab, the current one is in view. */
export function TabRow({
  current,
  className,
  children,
}: {
  current: string | undefined;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const row = ref.current;
    const tab = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !tab) return;
    // Moves the row alone: scrollIntoView could move the page too.
    row.scrollLeft =
      tab.offsetLeft - row.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2;
  }, [current]);
  return (
    <ul ref={ref} className={className}>
      {children}
    </ul>
  );
}
