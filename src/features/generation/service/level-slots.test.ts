import { describe, expect, it } from "vitest";
import { levelSlots } from "./level-slots";

const counts = (slots: string[]) => ({
  lots: slots.filter((level) => level === "lots").length,
  mots: slots.filter((level) => level === "mots").length,
  hots: slots.filter((level) => level === "hots").length,
});
const DEFAULT = { lots: 20, mots: 40, hots: 40 };

describe("levelSlots", () => {
  it.each([
    [12, { lots: 2, mots: 5, hots: 5 }],
    [20, { lots: 4, mots: 8, hots: 8 }],
    [5, { lots: 1, mots: 2, hots: 2 }],
    [2, { lots: 0, mots: 1, hots: 1 }],
    [1, { lots: 0, mots: 1, hots: 0 }],
    [0, { lots: 0, mots: 0, hots: 0 }],
  ])("splits %i questions by largest remainder", (total, expected) => {
    expect(counts(levelSlots(DEFAULT, total))).toEqual(expected);
  });

  it("orders the slots from LOTS to HOTS", () => {
    expect(levelSlots(DEFAULT, 5)).toEqual(["lots", "mots", "mots", "hots", "hots"]);
  });

  it("gives every slot to a single level", () => {
    expect(levelSlots({ lots: 0, mots: 0, hots: 100 }, 3)).toEqual([
      "hots",
      "hots",
      "hots",
    ]);
  });
});
