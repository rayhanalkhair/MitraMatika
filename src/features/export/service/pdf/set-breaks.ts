// Where a stimulus set starts a page, decided from a real layout rather than an estimate: each
// render records the pages a set lands on, and the next render moves the sets that straddle two
// pages. The height estimate runs 16 to 25 % high, too far off to decide this by itself.
//
// A set tries, in order: where it falls; on a fresh page with the section heading before it;
// on a fresh page without that heading (the heading stays at the foot of the page before);
// and when even that straddles, it is taller than a page and flows where it falls. A set with
// no question above it on its page never moves, so no page is left with only a title block or
// a heading: it starts where it falls, its stimulus no longer held with the first question.

/**
 * How a set is placed on the next pass. Left out: where it falls. `split`: where it falls, with
 * its stimulus free to leave the first question on the next page.
 */
export type SetMove = "withHeading" | "alone" | "split";

/** One layout pass: the moves to apply, and the pages the render reports back. */
export interface SetLayout {
  /** Placement units (counted through the document) whose set starts on a fresh page. */
  moves: ReadonlyMap<number, SetMove>;
  /** Probes (`lead:`, `start:`, `top:`, `end:` plus the unit), each with the page it landed on. */
  seen: Map<string, number>;
}

/** Renders per export at most: one per move a set can try, and the last that undoes them. */
export const MAX_LAYOUT_PASSES = 4;

/** Before the section heading that opens the set (only when there is one). */
export const leadProbe = (unit: number) => `lead:${String(unit)}`;
/** After the heading, before the set: where an `alone` move breaks. */
export const startProbe = (unit: number) => `start:${String(unit)}`;
/** Inside the stimulus block: the page the stimulus really starts on. */
export const topProbe = (unit: number) => `top:${String(unit)}`;
/** After the last question of the unit (every unit has one). */
export const endProbe = (unit: number) => `end:${String(unit)}`;

/**
 * The moves for the next pass. `tooTall` remembers the sets that straddle even from a fresh page,
 * so they are never moved again.
 */
export function nextMoves(layout: SetLayout, tooTall: Set<number>): Map<number, SetMove> {
  const next = new Map<number, SetMove>();
  const page = (key: string) => layout.seen.get(key);
  for (const key of layout.seen.keys()) {
    if (!key.startsWith("top:")) continue;
    const unit = Number(key.slice("top:".length));
    if (tooTall.has(unit)) continue;
    const top = page(key) ?? 0;
    const end = page(endProbe(unit)) ?? top;
    const lead = page(leadProbe(unit));
    const straddles = end > top;
    const move = layout.moves.get(unit);
    // No question above it on its page: moving would leave that page nearly empty.
    const before = page(endProbe(unit - 1));
    const firstOnPage =
      before === undefined || before < (lead ?? page(startProbe(unit)) ?? top);
    if (move === "split") {
      next.set(unit, "split");
    } else if (move === "alone") {
      if (straddles) tooTall.add(unit);
      else next.set(unit, "alone");
    } else if (move === "withHeading") {
      next.set(unit, straddles ? "alone" : "withHeading");
    } else if (firstOnPage) {
      // Straddling, or its stimulus pushed off the page under its heading: start where it falls.
      if (straddles || (lead !== undefined && lead < top)) next.set(unit, "split");
    } else if (straddles) {
      next.set(unit, lead === undefined ? "alone" : "withHeading");
    } else if (lead !== undefined && lead < top) {
      // The set fits, but its heading was left alone on the page before.
      next.set(unit, "withHeading");
    }
  }
  return next;
}

const same = (a: ReadonlyMap<number, SetMove>, b: ReadonlyMap<number, SetMove>) =>
  a.size === b.size && [...a].every(([unit, move]) => b.get(unit) === move);

/**
 * Runs `render` until the set moves settle, at most MAX_LAYOUT_PASSES times, and returns the
 * last result. A document whose sets all fit where they fall renders once.
 */
export async function layOutSets<T>(
  render: (layout: SetLayout) => Promise<T>,
): Promise<T> {
  let moves: ReadonlyMap<number, SetMove> = new Map();
  const tooTall = new Set<number>();
  for (let pass = 1; ; pass++) {
    const layout: SetLayout = { moves, seen: new Map() };
    const result = await render(layout);
    if (pass === MAX_LAYOUT_PASSES) return result;
    const next = nextMoves(layout, tooTall);
    if (same(next, moves)) return result;
    moves = next;
  }
}
