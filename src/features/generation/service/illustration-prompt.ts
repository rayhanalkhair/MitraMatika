// What the picture service is sent: one fixed template and words from the fixed scene list. No
// question text, name or number can pass, whatever the caller hands in.
import { keepSceneWords } from "@/lib/scene-words";

/** The prompt, or null when no listed word is left. */
export function illustrationPrompt(words: readonly string[]): string | null {
  const listed = keepSceneWords(words);
  if (listed.length === 0) return null;
  return `Simple flat illustration for a school worksheet, soft colours, plain background. Show these things, named in Indonesian: ${listed.join(", ")}. Absolutely no text, no letters, no numbers, no labels, no diagrams.`;
}
