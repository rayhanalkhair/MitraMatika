// The quality choices of a request (D-052), shared by the form (client) and the stored params.
import { z } from "zod";
import type { CognitiveLevel } from "@/lib/question-types";

export const GENERATION_STYLES = ["kontekstual", "langsung"] as const;
export type GenerationStyle = (typeof GENERATION_STYLES)[number];

/** Whether questions may come with a figure drawn from their numbers. */
export const PICTURE_MODES = ["off", "on"] as const;
export const FIGURE_MODES = ["off", "auto"] as const;
export type FigureMode = (typeof FIGURE_MODES)[number];

/** Percentages of the request per thinking level; they add up to 100. */
export type LevelMix = Record<CognitiveLevel, number>;

export const DEFAULT_LEVEL_MIX: LevelMix = { lots: 20, mots: 40, hots: 40 };

/** The form's "Tingkat berpikir" choices: the default mix or one level only. */
export const LEVEL_PRESETS = ["mix", "lots", "mots", "hots"] as const;
export type LevelPreset = (typeof LEVEL_PRESETS)[number];

export function levelMixOf(preset: LevelPreset): LevelMix {
  return preset === "mix"
    ? DEFAULT_LEVEL_MIX
    : { lots: 0, mots: 0, hots: 0, [preset]: 100 };
}

const share = z.number().int().min(0).max(100);

export const levelMixSchema = z
  .object({ lots: share, mots: share, hots: share })
  .refine((mix) => mix.lots + mix.mots + mix.hots === 100);
