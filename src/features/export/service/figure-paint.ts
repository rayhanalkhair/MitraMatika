// The colours of a figure on paper. The screen uses one colour at several strengths; print uses the
// same strengths as greys, which photocopy better than transparency.
import type { Paint } from "@/features/figures/scene";

export const PRINT_PAINT: Record<Paint, string> = {
  ink: "#000000",
  muted: "#c7c7c7",
  paper: "#ffffff",
  none: "none",
  tone1: "#dbdbdb",
  tone2: "#adadad",
  tone3: "#737373",
  tone4: "#383838",
};

/** A figure's drawing is in CSS pixels; this is its widest size on paper, in points. */
export const FIGURE_MAX_PT = 240;
