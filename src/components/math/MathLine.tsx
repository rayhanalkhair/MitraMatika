import { cn } from "@/lib/utils";
import { MathText } from "./MathText";

/**
 * A question as one line of a list; two lines where a table turns into blocks. What does not fit
 * ends with an ellipsis between words: a formula is shown whole or not at all, so the text wraps
 * and is clamped (`truncate` cuts through a formula and draws the ellipsis over it).
 */
export function MathLine({ text, className }: { text: string; className?: string }) {
  return (
    <MathText
      text={text.replace(/\s+/g, " ").replaceAll("$$", "$")}
      className={cn("line-clamp-1 min-w-0 @max-xl:line-clamp-2", className)}
    />
  );
}
