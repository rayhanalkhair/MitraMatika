import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Gives focus back as a dialog starts to close. Base UI does it only once the dialog has finished
 * leaving, and until then the keyboard would be nowhere.
 */
export function useFocusBack(
  open: boolean,
  popup: RefObject<HTMLElement | null>,
  {
    to,
    skip,
  }: {
    /** Where focus goes, if not to what had it as the dialog opened. */
    to?: RefObject<HTMLElement | null> | undefined;
    /** True when the page moves focus itself. */
    skip?: RefObject<boolean> | undefined;
  } = {},
) {
  const from = useRef<Element | null>(null);
  // Before the dialog takes focus; giving it back waits until the page is no longer marked inert.
  useLayoutEffect(() => {
    if (open) from.current = document.activeElement;
  }, [open]);
  useEffect(() => {
    if (!open) return;
    return () => {
      const at = document.activeElement;
      // Focus that has already moved elsewhere stays there.
      if (skip?.current || (at && at !== document.body && !popup.current?.contains(at)))
        return;
      const target = to?.current ?? from.current;
      if (target instanceof HTMLElement && target.isConnected) target.focus();
    };
  }, [open, popup, to, skip]);
}
