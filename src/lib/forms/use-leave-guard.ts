"use client";

import { useEffect, useState } from "react";

/**
 * While `dirty`, leaving asks first: the browser's own prompt for a closed or reloaded tab, and
 * `href` (set instead of following the link) for a link of the app, which the page asks about.
 */
export function useLeaveGuard(dirty: boolean) {
  const [href, setHref] = useState<string | null>(null);
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      // A new tab or a download leaves this page as it is.
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const link = (event.target as Element).closest("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      if (link.origin !== window.location.origin || link.hasAttribute("download")) return;
      // A jump within this page, such as the skip link, leaves nothing behind.
      const { pathname, search } = window.location;
      if (link.hash !== "" && link.pathname === pathname && link.search === search)
        return;
      event.preventDefault();
      event.stopPropagation();
      setHref(`${link.pathname}${link.search}`);
    };
    window.addEventListener("beforeunload", onUnload);
    // On the window, before the router's own handler sees the click.
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
  return {
    href,
    stay: () => {
      setHref(null);
    },
  };
}
