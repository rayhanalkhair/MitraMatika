"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useFocusBack } from "./use-focus-back";

const BUTTON =
  "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/**
 * A dialog for a task of its own: title, close button, a body that scrolls and a footer with the
 * actions at the right. It covers the screen on a phone.
 */
export function Modal({
  open,
  onOpenChange,
  title,
  children,
  footer,
  confirmClose = false,
  keepMounted = false,
  className,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** True while there is unsaved input: closing asks first. */
  confirmClose?: boolean;
  /** Keeps the content, and what runs in it, alive while closed. */
  keepMounted?: boolean;
  /** Added to the dialog, to change its width. */
  className?: string;
}) {
  const t = useTranslations("common.modal");
  const [asking, setAsking] = useState(false);
  const popupRef = useRef<HTMLDivElement>(null);
  useFocusBack(open, popupRef);

  function close() {
    setAsking(false);
    onOpenChange(false);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else if (confirmClose) setAsking((was) => !was);
        else close();
      }}
    >
      <Dialog.Portal keepMounted={keepMounted}>
        <Dialog.Backdrop className="motion-fade fixed inset-0 z-50 bg-black/40" />
        <Dialog.Popup
          ref={popupRef}
          inert={!open}
          className={cn(
            "motion-dialog fixed inset-0 z-50 flex flex-col bg-card text-foreground shadow-lg sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[85dvh] sm:w-[calc(100%-2rem)] sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border",
            className,
          )}
        >
          <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
            <Dialog.Title className="min-w-0 font-heading text-lg font-bold break-words">
              {title}
            </Dialog.Title>
            <Dialog.Close
              aria-label={t("close")}
              className={cn(BUTTON, "size-11 shrink-0 px-0 hover:bg-accent")}
            >
              <X aria-hidden="true" className="size-5" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          {confirmClose && asking ? (
            <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-warning-soft px-4 py-3">
              <p
                role="alert"
                className="mr-auto text-sm font-medium text-warning-foreground"
              >
                {t("unsaved")}
              </p>
              <button
                type="button"
                onClick={() => {
                  setAsking(false);
                }}
                className={cn(BUTTON, "border bg-card hover:bg-accent")}
              >
                {t("stay")}
              </button>
              <button
                type="button"
                onClick={close}
                className={cn(BUTTON, "bg-destructive text-white hover:opacity-90")}
              >
                {t("discard")}
              </button>
            </div>
          ) : (
            footer && (
              <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-3">
                {footer}
              </div>
            )
          )}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
