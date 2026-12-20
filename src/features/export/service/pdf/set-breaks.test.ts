import { describe, expect, it } from "vitest";
import {
  layOutSets,
  MAX_LAYOUT_PASSES,
  nextMoves,
  type SetLayout,
  type SetMove,
} from "./set-breaks";

const layout = (
  seen: Record<string, number>,
  moves: Record<number, SetMove> = {},
): SetLayout => ({
  moves: new Map(Object.entries(moves).map(([unit, move]) => [Number(unit), move])),
  seen: new Map(Object.entries(seen)),
});

const asObject = (moves: Map<number, SetMove>) => Object.fromEntries(moves);

describe("nextMoves", () => {
  it("moves a set that straddles two pages, with its heading", () => {
    const seen = { "end:0": 1, "lead:1": 1, "start:1": 1, "top:1": 1, "end:1": 2 };
    expect(asObject(nextMoves(layout(seen), new Set()))).toEqual({ 1: "withHeading" });
  });

  it("moves a set without a heading on its own", () => {
    const seen = { "end:0": 1, "start:1": 1, "top:1": 1, "end:1": 2 };
    expect(asObject(nextMoves(layout(seen), new Set()))).toEqual({ 1: "alone" });
  });

  it("leaves a set that fits where it falls", () => {
    const seen = { "end:0": 1, "lead:1": 1, "start:1": 1, "top:1": 1, "end:1": 1 };
    expect(nextMoves(layout(seen), new Set()).size).toBe(0);
  });

  it("brings along a heading left alone on the page before", () => {
    const seen = { "end:0": 1, "lead:1": 1, "start:1": 1, "top:1": 2, "end:1": 2 };
    expect(asObject(nextMoves(layout(seen), new Set()))).toEqual({ 1: "withHeading" });
  });

  it("lets a set with no question above it start where it falls, split if need be", () => {
    // From the top of a page.
    const atTop = { "end:0": 1, "start:1": 2, "top:1": 2, "end:1": 3 };
    expect(asObject(nextMoves(layout(atTop), new Set()))).toEqual({ 1: "split" });
    // Under the title block, its stimulus pushed to the next page away from its heading.
    const underTitle = { "lead:0": 1, "start:0": 1, "top:0": 2, "end:0": 2 };
    expect(asObject(nextMoves(layout(underTitle), new Set()))).toEqual({ 0: "split" });
    // And it stays so.
    const placed = { "lead:0": 1, "start:0": 1, "top:0": 1, "end:0": 2 };
    expect(asObject(nextMoves(layout(placed, { 0: "split" }), new Set()))).toEqual({
      0: "split",
    });
  });

  it("leaves a set under the title block that fits where it falls", () => {
    const seen = { "lead:0": 1, "start:0": 1, "top:0": 1, "end:0": 1 };
    expect(nextMoves(layout(seen), new Set()).size).toBe(0);
  });

  it("drops the heading when the set fits a page only without it", () => {
    const seen = { "end:0": 1, "lead:1": 2, "start:1": 2, "top:1": 2, "end:1": 3 };
    const moves = { 1: "withHeading" as const };
    expect(asObject(nextMoves(layout(seen, moves), new Set()))).toEqual({ 1: "alone" });
  });

  it("keeps a move that worked", () => {
    const seen = { "end:0": 1, "lead:1": 1, "start:1": 2, "top:1": 2, "end:1": 2 };
    const moves = { 1: "alone" as const };
    expect(asObject(nextMoves(layout(seen, moves), new Set()))).toEqual({ 1: "alone" });
  });

  it("lets a set flow when it straddles even alone on a fresh page, and never moves it again", () => {
    const tooTall = new Set<number>();
    const moved = { "end:0": 1, "start:1": 2, "top:1": 2, "end:1": 3 };
    expect(nextMoves(layout(moved, { 1: "alone" }), tooTall).size).toBe(0);
    expect([...tooTall]).toEqual([1]);
    const back = { "end:0": 1, "start:1": 1, "top:1": 1, "end:1": 2 };
    expect(nextMoves(layout(back), tooTall).size).toBe(0);
  });
});

describe("layOutSets", () => {
  it("renders once when no set straddles", async () => {
    let passes = 0;
    await layOutSets((sets) => {
      passes += 1;
      sets.seen.set("start:0", 1).set("top:0", 1).set("end:0", 1);
      return Promise.resolve(passes);
    });
    expect(passes).toBe(1);
  });

  it("renders again with the move, and stops once the moves settle", async () => {
    const asked: SetMove[][] = [];
    const result = await layOutSets((sets) => {
      asked.push([...sets.moves.values()]);
      const moved = sets.moves.has(1);
      sets.seen
        .set("end:0", 1)
        .set("start:1", moved ? 2 : 1)
        .set("top:1", moved ? 2 : 1)
        .set("end:1", 2);
      return Promise.resolve(asked.length);
    });
    expect(asked).toEqual([[], ["alone"]]);
    expect(result).toBe(2);
  });

  it("stops after the last allowed pass", async () => {
    let passes = 0;
    await layOutSets((sets) => {
      passes += 1;
      // A new set straddling after other content on every pass.
      const unit = passes * 10;
      sets.seen.set(`end:${String(unit - 1)}`, 1);
      sets.seen.set(`start:${String(unit)}`, 1).set(`top:${String(unit)}`, 1);
      sets.seen.set(`end:${String(unit)}`, 2);
      return Promise.resolve(passes);
    });
    expect(passes).toBe(MAX_LAYOUT_PASSES);
  });
});
