import { describe, expect, it } from "vitest";
import { figureAlt } from "./alt";
import { FIGURE_SAMPLES } from "./samples";
import { figureSchema } from "./spec";

const alt = (spec: unknown) => figureAlt(figureSchema.parse(spec));

describe("figureAlt", () => {
  it.each(Object.entries(FIGURE_SAMPLES))("describes the %s", (_name, spec) => {
    expect(alt(spec).length).toBeGreaterThan(8);
  });

  it("says what a right triangle shows", () => {
    expect(alt(FIGURE_SAMPLES.triangle)).toBe(
      "Segitiga ABC, siku-siku di B, AB = 6 cm, BC = 8 cm, CA = x.",
    );
  });

  // The second solve reads the figure through this text, so it must carry every value.
  it("carries the data of a chart, a table and a number line", () => {
    expect(alt(FIGURE_SAMPLES.pie_chart)).toBe(
      "Diagram lingkaran: Jalan kaki 35%, Sepeda 25%, Motor 30%, Bus 10%.",
    );
    expect(alt(FIGURE_SAMPLES.table)).toBe(
      "Tabel: Nilai | 6 | 7 | 8; Banyak siswa | 4 | 9 | 7.",
    );
    expect(alt(FIGURE_SAMPLES.grouped_bars)).toContain("Putri: 7A 18, 7B 15, 7C 20");
    expect(alt(FIGURE_SAMPLES.number_line)).toContain("titik p di -2");
    expect(alt(FIGURE_SAMPLES.coordinate)).toContain("A(-2, 1)");
    expect(alt(FIGURE_SAMPLES.coordinate)).toContain("y = -x + 2");
  });

  it("carries the measures of a solid and an angle", () => {
    expect(alt(FIGURE_SAMPLES.cuboid)).toBe(
      "Balok, panjang 10 cm, lebar 4 cm, tinggi 6 cm.",
    );
    expect(alt(FIGURE_SAMPLES.angle)).toBe(
      "Sudut di titik O: sudut AOB = 110°, sudut BOC = x°.",
    );
  });
});
