import { Ellipsis } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { iconButton } from "./styles";

// No "use client": rendered only by AssessmentEditor (a client module).

/**
 * A "..." button with the page's rarer actions under it. The actions stay in the page while
 * closed, so a dialog one of them opened is not lost.
 */
export function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      // A dialog opened from here takes Escape for itself.
      if (event.key !== "Escape" || (event.target as Element).closest("dialog")) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          setOpen((was) => !was);
        }}
        className={iconButton}
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </button>
      <div
        id={panelId}
        hidden={!open}
        inert={!open}
        className="motion-menu absolute top-full right-0 z-20 mt-1 w-max rounded-lg border bg-card px-3 py-1 shadow-card"
      >
        {children}
      </div>
    </div>
  );
}
