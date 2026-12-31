"use client";

import { useSyncExternalStore } from "react";

const TOUCH = "(pointer: coarse)";

/** A phone or tablet, where the camera is a choice of its own. */
export function useTouchDevice(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TOUCH);
      query.addEventListener("change", onChange);
      return () => {
        query.removeEventListener("change", onChange);
      };
    },
    () => window.matchMedia(TOUCH).matches,
    () => false,
  );
}
