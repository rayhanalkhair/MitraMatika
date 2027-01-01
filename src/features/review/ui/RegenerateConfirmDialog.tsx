"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { useFocusBack } from "@/components/ui/use-focus-back";

const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors duration-150";

/** Asked before a question saved to the bank is regenerated: it may leave the bank. */
export function RegenerateConfirmDialog({
  open,
  // The type has a part no check covers, so the new version can never pass.
  unchecked,
  // The type has an answer rule, which the new version gets from the teacher's default.
  rules,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  unchecked: boolean;
  rules: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const t = useTranslations("review.regenerate.confirm");
  const popupRef = useRef<HTMLDivElement>(null);
  useFocusBack(open, popupRef);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="motion-fade fixed inset-0 bg-black/40" />
        <Dialog.Popup
          ref={popupRef}
          inert={!open}
          className="motion-dialog fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col gap-4 overflow-y-auto rounded-t-xl border bg-card p-6 shadow-lg sm:inset-auto sm:top-1/2 sm:left-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl"
        >
          <Dialog.Title className="font-heading text-lg font-bold">
            {t("title")}
          </Dialog.Title>
          <Dialog.Description className="text-sm">
            {t(unchecked ? "unchecked" : "checked")}
            {rules && ` ${t("rules")}`}
          </Dialog.Description>
          <div className="flex flex-wrap justify-end gap-3">
            <Dialog.Close
              className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
            >
              {t("cancel")}
            </Dialog.Close>
            <button
              type="button"
              onClick={() => {
                onOpenChange(false);
                onConfirm();
              }}
              className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
            >
              {t("submit")}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
