import { describe, expect, it } from "vitest";
import { FIGURE_SAMPLES } from "../samples";
import { figureSchema } from "../spec";
import { layoutBarChart, layoutLineChart, layoutPieChart } from "./charts";
import { layoutFigure } from "./index";
import { flatten, parsed, testSamples, textsOf } from "./test-support";

describe("charts and tables", () => {
  testSamples("bar_chart", ["bar_chart", "grouped_bars"], layoutBarChart);
  testSamples("pie_chart", ["pie_chart"], layoutPieChart);
  testSamples("line_chart", ["line_chart"], layoutLineChart);

  it("writes the values a question may ask about", () => {
    const pie = layoutPieChart(parsed("pie_chart", FIGURE_SAMPLES.pie_chart));
    expect(textsOf(pie)).toEqual(
      expect.arrayContaining(["1. Jalan kaki: 35%", "4. Bus: 10%"]),
    );
    const bars = layoutBarChart(parsed("bar_chart", FIGURE_SAMPLES.bar_chart));
    expect(textsOf(bars)).toEqual(expect.arrayContaining(["Senin", "12", "18", "Buku"]));
  });

  it("switches to lying bars when the names do not fit under the axis", () => {
    const scene = layoutBarChart(
      parsed("bar_chart", {
        kind: "bar_chart",
        categories: Array.from({ length: 8 }, (_, i) => `Kelompok belajar ${String(i)}`),
        series: [{ values: [1, 2, 3, 4, 5, 6, 7, 8] }],
      }),
    );
    const rects = flatten(scene.nodes).filter((n) => n.t === "rect");
    expect(rects.map((r) => (r as { height: number }).height)).toEqual(Array(8).fill(13));
  });

  it("gives a table as headers and rows, and every other kind as a scene", () => {
    expect(layoutFigure(figureSchema.parse(FIGURE_SAMPLES.table))).toEqual({
      type: "table",
      table: {
        headers: ["Nilai", "6", "7", "8"],
        rows: [["Banyak siswa", "4", "9", "7"]],
      },
    });
    for (const [name, sample] of Object.entries(FIGURE_SAMPLES)) {
      if (name === "table") continue;
      expect(layoutFigure(figureSchema.parse(sample)).type).toBe("scene");
    }
  });
});
