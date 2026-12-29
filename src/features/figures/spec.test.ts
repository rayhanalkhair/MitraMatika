import { describe, expect, it } from "vitest";
import { FIGURE_MAX_BYTES, figureSchema, parseFigure, readFigure } from "./spec";
import { FIGURE_SAMPLES } from "./samples";

describe("figure spec", () => {
  it.each(Object.entries(FIGURE_SAMPLES))("accepts the %s sample", (_name, spec) => {
    expect(figureSchema.safeParse(spec).success).toBe(true);
  });

  it("keeps a parsed spec unchanged when it is parsed again", () => {
    for (const spec of Object.values(FIGURE_SAMPLES)) {
      const once = figureSchema.parse(spec);
      expect(figureSchema.parse(once)).toEqual(once);
    }
  });

  it("drops keys it does not know, markup included", () => {
    const parsed = figureSchema.parse({
      ...FIGURE_SAMPLES.triangle,
      svg: "<script>alert(1)</script>",
      onload: "x",
    });
    expect(parsed).not.toHaveProperty("svg");
    expect(parsed).not.toHaveProperty("onload");
  });

  it("reads LaTeX in a label as plain text", () => {
    const parsed = figureSchema.parse({
      kind: "angle",
      vertex: "O",
      arms: ["A", "B"],
      angles: [{ degrees: 45, label: "$45^\\circ$" }],
    });
    expect(parsed).toMatchObject({ angles: [{ label: "45°" }] });
    const roots = figureSchema.parse({
      kind: "circle",
      radius: { label: "$\\sqrt{2}$ cm^2" },
    });
    expect(roots).toMatchObject({ radius: { label: "√2 cm²" } });
  });

  it("removes characters that are not allowed in XML", () => {
    const parsed = figureSchema.parse({
      kind: "circle",
      radius: { label: "7\u0000 \u0008cm￿" },
    });
    expect(parsed).toMatchObject({ radius: { label: "7 cm" } });
  });

  it("treats null and empty text as absent", () => {
    const parsed = figureSchema.parse({
      kind: "circle",
      radius: { label: "7 cm", length: null },
      diameter: null,
      center: "",
    });
    expect(parsed).toEqual({ kind: "circle", radius: { label: "7 cm" } });
  });

  it.each<[string, unknown]>([
    ["an unknown kind", { kind: "picture" }],
    ["raw SVG", "<svg onload='x'/>"],
    ["a label past 24 characters", { kind: "circle", radius: { label: "x".repeat(25) } }],
    ["a number that is not finite", { kind: "circle", radius: { length: Infinity } }],
    ["a negative length", { kind: "circle", radius: { length: -1 } }],
    ["a huge number", { kind: "circle", radius: { length: 1e9 } }],
    [
      "a number line with too many ticks",
      { kind: "number_line", min: 0, max: 100, step: 1 },
    ],
    [
      "a number line that ends before it starts",
      { kind: "number_line", min: 3, max: 1, step: 1 },
    ],
    ["a number line with a zero step", { kind: "number_line", min: 0, max: 5, step: 0 }],
    ["an empty axis range", { kind: "coordinate", x: [2, 2], y: [0, 5] }],
    [
      "a table row of the wrong length",
      { kind: "table", headers: ["a", "b"], rows: [["1"]] },
    ],
    [
      "a series of the wrong length",
      { kind: "bar_chart", categories: ["a", "b"], series: [{ values: [1] }] },
    ],
    [
      "a pie slice below zero",
      {
        kind: "pie_chart",
        slices: [
          { label: "a", value: -1 },
          { label: "b", value: 2 },
        ],
      },
    ],
    [
      "a pie of zeros",
      {
        kind: "pie_chart",
        slices: [
          { label: "a", value: 0 },
          { label: "b", value: 0 },
        ],
      },
    ],
  ])("refuses %s", (_name, spec) => {
    expect(figureSchema.safeParse(spec).success).toBe(false);
  });

  it("takes a table of up to 20 rows and refuses 21", () => {
    const table = (n: number) => ({
      kind: "table",
      headers: ["x", "y"],
      rows: Array.from({ length: n }, (_, i) => [String(i), String(i * 2)]),
    });
    expect(figureSchema.safeParse(table(20)).success).toBe(true);
    expect(figureSchema.safeParse(table(21)).success).toBe(false);
  });

  it("refuses a spec whose stored JSON is over the size cap", () => {
    const rows = Array.from({ length: 10 }, () =>
      Array.from({ length: 6 }, () => "é".repeat(80)),
    );
    const spec = {
      kind: "table",
      headers: rows[0],
      rows,
    };
    expect(FIGURE_MAX_BYTES).toBe(8_192);
    expect(figureSchema.safeParse(spec).success).toBe(false);
  });

  it("names why a spec is refused", () => {
    const result = parseFigure({ kind: "picture" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toBe("");
  });

  it("reads a stored value, and nothing it cannot read", () => {
    expect(readFigure(FIGURE_SAMPLES.table)).toMatchObject({ kind: "table" });
    expect(readFigure(null)).toBeNull();
    expect(readFigure({ kind: "gambar" })).toBeNull();
  });
});
