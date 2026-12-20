// Destructive actions (delete, move to trash, remove, discard) read red at rest, not only on
// hover, so the teacher sees the risk before pointing at it. The text keeps the 4.5:1 contrast of
// `text-destructive` on the card background; the hover adds the soft red fill.

/** A 44 px square icon button that removes or deletes something. */
export const destructiveIconButtonClass =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-destructive transition-colors duration-150 hover:bg-destructive-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60";

/** The colour part only, added to a control that keeps its own shape. */
export const destructiveTextClass = "text-destructive hover:bg-destructive-soft";
