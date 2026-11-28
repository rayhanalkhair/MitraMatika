"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The note that says a check was made ("Masih menunggu persetujuan. Dicek pukul 10.45."). The page
 * is loaded fresh when "Cek lagi" is pressed, and a live region that is already filled when the
 * page loads is not announced, so the note takes focus once: a keyboard or screen-reader user
 * lands on the result instead of at the top of the page. It is a focus target, not a tab stop.
 */
export function CheckedNote({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      className="rounded-md text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </p>
  );
}
