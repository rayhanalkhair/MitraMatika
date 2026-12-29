import { describe, expect, it } from "vitest";
import { ENABLED_QUESTION_TYPES, MAX_SET_SIZE, MIN_SET_SIZE } from "@/lib/question-types";
import { planBatches, planTopUps, MAX_BATCH_SIZE, setCapacity } from "./plan-batches";
import { levelSlots } from "./level-slots";

const MIX = { lots: 20, mots: 40, hots: 40 };
const params = (
  composition: { type: "multiple_choice"; count: number; stimulusSet?: boolean }[],
) => ({
  composition,
  levels: MIX,
  quantity: composition.reduce((sum, row) => sum + row.count, 0),
});

describe("planBatches", () => {
  it("splits 20 multiple-choice questions into 4 batches of 5", () => {
    const plan = planBatches(params([{ type: "multiple_choice", count: 20 }]));
    expect(plan.map((batch) => batch.count)).toEqual([5, 5, 5, 5]);
    expect(plan.map((batch) => batch.index)).toEqual([0, 1, 2, 3]);
    expect(plan.map((batch) => batch.start)).toEqual([0, 5, 10, 15]);
  });

  it("puts the remainder in a last, smaller batch", () => {
    const plan = planBatches(params([{ type: "multiple_choice", count: 12 }]));
    expect(plan.map((batch) => batch.count)).toEqual([5, 5, 2]);
  });

  it("never mixes types in one batch and keeps the rows in order", () => {
    const plan = planBatches(
      params([
        { type: "multiple_choice", count: 3 },
        { type: "multiple_choice", count: 6 },
      ]),
    );
    expect(plan.map((batch) => batch.count)).toEqual([3, 5, 1]);
    expect(plan.map((batch) => batch.start)).toEqual([0, 3, 8]);
  });

  it("hands each batch its slice of the levels worked out over the whole request", () => {
    const slots = levelSlots(MIX, 20);
    const plan = planBatches(params([{ type: "multiple_choice", count: 20 }]));
    expect(plan.flatMap((batch) => batch.levels)).toEqual(slots);
    expect(plan[0].levels).toEqual(slots.slice(0, 5));
    // 20 / 40 / 40 of 20 is 4 / 8 / 8; per batch of 5 alone it would be 1 / 2 / 2.
    expect(
      plan.flatMap((batch) => batch.levels).filter((l) => l === "lots"),
    ).toHaveLength(4);
  });

  it("keeps a set row whole", () => {
    const plan = planBatches(
      params([
        { type: "multiple_choice", count: 3, stimulusSet: true },
        { type: "multiple_choice", count: 4 },
      ]),
    );
    expect(plan.map((batch) => [batch.count, batch.stimulusSet])).toEqual([
      [3, true],
      [4, false],
    ]);
  });

  it("caps a batch so its tokens fit the per-minute budget", () => {
    // 1,600 tokens per multiple-choice question: 6,000 per minute fits 3.
    const plan = planBatches(params([{ type: "multiple_choice", count: 5 }]), {
      perMinute: 6_000,
    });
    expect(plan.map((batch) => batch.count)).toEqual([3, 2]);
  });

  it("gives every batch at least one question even under a tiny budget", () => {
    const plan = planBatches(params([{ type: "multiple_choice", count: 2 }]), {
      perMinute: 10,
    });
    expect(plan.map((batch) => batch.count)).toEqual([1, 1]);
  });

  it("never exceeds the batch size limit and covers the whole request", () => {
    for (let total = 1; total <= 20; total += 1) {
      const plan = planBatches(params([{ type: "multiple_choice", count: total }]));
      expect(Math.max(...plan.map((batch) => batch.count))).toBeLessThanOrEqual(
        MAX_BATCH_SIZE,
      );
      expect(plan.reduce((sum, batch) => sum + batch.count, 0)).toBe(total);
    }
  });

  it("offers each type a set the per-minute budget can write in one call", () => {
    for (const type of ENABLED_QUESTION_TYPES) {
      expect(MAX_SET_SIZE[type]).toBeGreaterThanOrEqual(MIN_SET_SIZE);
      expect(MAX_SET_SIZE[type]).toBeLessThanOrEqual(setCapacity(type, 8_000, false));
    }
  });

  it("leaves figures out of a set that is too large to afford them", () => {
    const plan = planBatches({
      composition: [
        { type: "essay", count: 3, stimulusSet: true },
        { type: "multiple_choice", count: 5, stimulusSet: true },
      ],
      levels: MIX,
      quantity: 8,
      figures: "auto",
    });
    expect(plan.map((batch) => [batch.count, batch.figures])).toEqual([
      [3, false],
      [5, undefined],
    ]);
  });

  it("is deterministic", () => {
    const input = params([{ type: "multiple_choice", count: 17 }]);
    expect(planBatches(input)).toEqual(planBatches(input));
  });
});

describe("planTopUps", () => {
  const plan = planBatches({
    composition: [
      { type: "multiple_choice", count: 5 },
      { type: "multiple_choice", count: 5, stimulusSet: true },
      { type: "multiple_choice", count: 2 },
    ],
    levels: MIX,
    quantity: 12,
  });
  const saved = (batchNo: number, levels: readonly (string | null)[]) =>
    levels.map((level) => ({ batchNo, level }));

  it("asks for the missing questions of each short batch, at the levels still owed", () => {
    const first = plan[0].levels;
    const topUps = planTopUps(plan, [
      ...saved(1, first.slice(1, 4)),
      ...saved(2, plan[1].levels.slice(1)),
      ...saved(3, plan[2].levels),
    ]);
    expect(topUps).toEqual([
      {
        ...plan[0],
        index: 3,
        start: 3,
        count: 2,
        levels: [first[0], first[4]],
      },
    ]);
  });

  it("asks for as many as are missing when the model named other levels", () => {
    const [topUp] = planTopUps(plan.slice(2), saved(3, [null]));
    expect(topUp.levels).toEqual(plan[2].levels.slice(0, 1));
  });
});
