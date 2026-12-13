// The optional scene words of a generated question, on every type: only words of the fixed list
// survive parsing, and a bad value is no value, never a refusal.
import { z } from "zod";
import { keepSceneWords } from "@/lib/scene-words";

export const sceneField = z
  .unknown()
  .transform((value) => {
    const words = keepSceneWords(value);
    return words.length > 0 ? words : undefined;
  })
  .optional();
