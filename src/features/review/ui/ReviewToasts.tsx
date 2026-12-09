"use client";

// The review page's toasts: the undo after "Setujui semua yang lolos" and the result of a save.
// One at a time, above the save bar and the bottom nav; announced politely, kept while hovered or
// focused, and reachable by keyboard (F6 moves to the toast region).
import { Toast } from "@base-ui/react/toast";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

export const useReviewToasts = Toast.useToastManager;

function ToastList() {
  const t = useTranslations("review.toast");
  const { toasts } = Toast.useToastManager();
  return toasts.map((toast) => (
    <Toast.Root
      key={toast.id}
      toast={toast}
      className="flex min-w-0 items-center gap-2 rounded-lg border bg-card py-1 pr-1 pl-4 shadow-lg transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0"
    >
      <Toast.Content className="flex min-w-0 flex-1 flex-col py-2">
        <Toast.Title
          className={`text-sm font-medium ${toast.type === "error" ? "text-destructive" : "text-foreground"}`}
        />
        <Toast.Description className="text-sm text-muted-foreground" />
      </Toast.Content>
      <Toast.Action className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-primary transition-colors duration-150 hover:bg-secondary" />
      <Toast.Close
        aria-label={t("close")}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </Toast.Close>
    </Toast.Root>
  ));
}

export function ReviewToastProvider({ children }: { children: ReactNode }) {
  return (
    <Toast.Provider limit={1}>
      {children}
      <Toast.Portal>
        <Toast.Viewport className="fixed inset-x-4 bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom)+4.5rem)] z-50 mx-auto flex max-w-md flex-col md:bottom-20">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
