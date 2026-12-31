import {
  AlignLeft,
  Cable,
  Calculator,
  CircleDot,
  Layers,
  ListChecks,
  ListTree,
  Shapes,
  TextCursorInput,
  ThumbsUp,
  ToggleLeft,
  type LucideIcon,
} from "lucide-react";
import type { CompositionKind } from "@/lib/question-types";

/** The icon of each kind of question, the same on every page; decorative, beside its name. */
export const QUESTION_KIND_ICONS: Record<
  CompositionKind | "complex_choice" | "stimulus_set",
  LucideIcon
> = {
  multiple_choice: CircleDot,
  short_answer: TextCursorInput,
  essay: AlignLeft,
  hitungan: Calculator,
  complex_choice: Shapes,
  multi_select: ListChecks,
  true_false: ToggleLeft,
  agree: ThumbsUp,
  matching: Cable,
  two_tier: ListTree,
  stimulus_set: Layers,
};
