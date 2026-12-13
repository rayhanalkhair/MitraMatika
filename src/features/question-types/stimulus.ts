// The shared text, table or figure of a stimulus set, as stored in `stimuli`.
import { figureAlt } from "@/features/figures/alt";
import type { FigureSpec } from "@/features/figures/spec";

/** The longest stimulus text, written by the model or by the teacher. */
export const STIMULUS_BODY_MAX = 1_500;

export type StimulusKind = "text" | "table" | "figure";

export interface StimulusContent {
  bodyMd: string;
  figure?: FigureSpec | null;
}

export const stimulusKind = (figure: FigureSpec | null | undefined): StimulusKind =>
  figure ? (figure.kind === "table" ? "table" : "figure") : "text";

/** The stimulus as a reader without the drawing needs it: the figure follows in words. */
export function stimulusText({ bodyMd, figure }: StimulusContent): string {
  return figure ? `${bodyMd}\n\nGambar pada stimulus: ${figureAlt(figure)}` : bodyMd;
}
