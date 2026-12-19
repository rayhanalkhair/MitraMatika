// What the picture service is sent: one fixed template and the fixed English of words from the
// scene list. No question text, name or number can pass, whatever the caller hands in.
import { sceneEnglish } from "@/lib/scene-words";

/** The prompt, or null when no listed word is left. */
export function illustrationPrompt(words: readonly string[]): string | null {
  const things = sceneEnglish(words);
  if (things.length === 0) return null;
  return `Simple flat illustration for a school worksheet, soft colours, plain background. Show these things: ${things.join(", ")}. Absolutely no text, no letters, no numbers, no labels, no diagrams.`;
}
