import { describe, expect, it } from "vitest";
import { applyFigureValues, figureFields, figureValues } from "./fields";
import { FIGURE_SAMPLES } from "./samples";
import { degreesOf, lengthOf, parseFigure, type FigureSpec } from "./spec";

const spec = (input: unknown): FigureSpec => {
  const parsed = parseFigure(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.spec;
};

/** The spec with the field at `path` set to `value`, parsed. */
function edited(input: unknown, path: string, value: string) {
  const figure = spec(input);
  const values = figureValues(figure);
  const index = figureFields(figure).findIndex((f) => f.path.join(".") === path);
  if (index < 0) throw new Error(`no field ${path}`);
  values[index] = value;
  return parseFigure(applyFigureValues(figure, values));
}

const ok = (result: ReturnType<typeof parseFigure>): FigureSpec => {
  if (!result.ok) throw new Error(result.error);
  return result.spec;
};

describe("figureFields", () => {
  it("gives every kind fields, and unchanged values give back the same figure", () => {
    for (const [name, input] of Object.entries(FIGURE_SAMPLES)) {
      const figure = spec(input);
      expect(figureFields(figure).length, name).toBeGreaterThan(0);
      expect(
        ok(parseFigure(applyFigureValues(figure, figureValues(figure)))),
        name,
      ).toEqual(figure);
    }
  });

  it("draws a new bare length as long as it says", () => {
    const next = ok(edited(FIGURE_SAMPLES.triangle, "sides.0.label", "9 cm"));
    if (next.kind !== "triangle") throw new Error();
    expect(lengthOf(next.sides?.[0])).toBe(9);
    expect(next.sides?.[0].label).toBe("9 cm");
  });

  it("keeps the drawn length under a label that names none", () => {
    const next = ok(edited(FIGURE_SAMPLES.triangle, "sides.0.label", "p"));
    if (next.kind !== "triangle") throw new Error();
    expect(next.sides?.[0]).toEqual({ label: "p", length: 6 });
  });

  it("turns a new bare angle into the angle drawn", () => {
    const next = ok(edited(FIGURE_SAMPLES.angle, "angles.0.label", "120°"));
    if (next.kind !== "angle") throw new Error();
    expect(degreesOf(next.angles[0])).toBe(120);
  });

  it("adds a label to a side that had none, and removes one that is emptied", () => {
    const added = ok(edited(FIGURE_SAMPLES.square, "sides.1.label", "7 cm"));
    if (added.kind !== "quadrilateral") throw new Error();
    expect(added.sides?.[1]).toEqual({ label: "7 cm" });
    const emptied = ok(edited(FIGURE_SAMPLES.square, "sides.0.label", " "));
    if (emptied.kind !== "quadrilateral") throw new Error();
    expect(emptied.sides?.[0].label).toBeUndefined();
  });

  it("reads a comma decimal in a number field", () => {
    const next = ok(edited(FIGURE_SAMPLES.bar_chart, "series.0.values.0", "12,5"));
    if (next.kind !== "bar_chart") throw new Error();
    expect(next.series[0].values[0]).toBe(12.5);
  });

  it("refuses what is not a number, and an emptied number", () => {
    expect(edited(FIGURE_SAMPLES.bar_chart, "series.0.values.0", "dua").ok).toBe(false);
    expect(edited(FIGURE_SAMPLES.bar_chart, "series.0.values.0", "").ok).toBe(false);
  });

  it("ticks and clears an open end of a number line", () => {
    const next = ok(edited(FIGURE_SAMPLES.number_line, "intervals.0.toOpen", "1"));
    if (next.kind !== "number_line") throw new Error();
    expect(next.intervals?.[0].toOpen).toBe(true);
    const cleared = ok(edited(FIGURE_SAMPLES.number_line, "intervals.0.fromOpen", ""));
    if (cleared.kind !== "number_line") throw new Error();
    expect(cleared.intervals?.[0].fromOpen).toBeUndefined();
  });

  it("edits a table cell, keeping an empty one empty", () => {
    const next = ok(edited(FIGURE_SAMPLES.table, "rows.0.1", ""));
    if (next.kind !== "table") throw new Error();
    expect(next.rows[0][1]).toBe("");
  });
});

describe("a number typed the Indonesian way", () => {
  it.each([
    ["1.200", 1200],
    ["1.000", 1000],
    ["234.567,5", 234567.5],
    ["2,5", 2.5],
    ["2.5", 2.5],
    ["0.125", 0.125],
  ])("reads %s as %d", (typed, value) => {
    const next = ok(edited(FIGURE_SAMPLES.bar_chart, "series.0.values.0", typed));
    if (next.kind !== "bar_chart") throw new Error();
    expect(next.series[0].values[0]).toBe(value);
  });
});

describe("a segment", () => {
  it("has a field for its label", () => {
    const next = ok(edited(FIGURE_SAMPLES.coordinate, "segments.0.label", "p"));
    if (next.kind !== "coordinate") throw new Error();
    expect(next.segments?.[0].label).toBe("p");
  });
});
