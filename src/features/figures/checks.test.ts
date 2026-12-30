import { describe, expect, it } from "vitest";
import { checkFigure } from "./checks";
import { FIGURE_SAMPLES } from "./samples";
import { figureSchema } from "./spec";

const check = (spec: unknown, source: string[] = []) =>
  checkFigure(figureSchema.parse(spec), source);

// The numbers each sample shows, as a stem would name them.
const STEM = ["6 7 8 12 5 13 14 4 10 16 18 70 120 21 20 80 110 15 12 13", "y = -x + 2"];

describe("checkFigure", () => {
  it.each(Object.entries(FIGURE_SAMPLES))("passes the %s sample", (_name, spec) => {
    expect(check(spec, STEM)).toEqual([]);
  });

  describe("a number in a label must be in the question", () => {
    const circle = { kind: "circle", radius: { label: "14 cm" } };

    it("catches a number the question does not name", () => {
      expect(check(circle, ["Jari-jari lingkaran 7 cm."])).toEqual([
        "Angka 14 pada gambar tidak ada di soal.",
      ]);
    });

    it.each([
      ["the stem", "Sebuah lingkaran berjari-jari 14 cm."],
      ["a claim", "22/7*14^2"],
      ["a decimal written with a dot", "14.0"],
    ])("accepts one named in %s", (_where, text) => {
      expect(check(circle, [text])).toEqual([]);
    });

    it("reads Indonesian decimals and thousands", () => {
      const spec = {
        kind: "circle",
        radius: { label: "2,5 m" },
        diameter: { label: "1.000 cm" },
      };
      expect(check(spec, ["2.5", "1000"])).toEqual([]);
      expect(check(spec, ["2,5 dan 1.000"])).toEqual([]);
    });

    it("leaves the data of a chart or a table alone", () => {
      expect(check(FIGURE_SAMPLES.table, ["Berapa rata-ratanya?"])).toEqual([]);
      expect(check(FIGURE_SAMPLES.bar_chart, ["Hari apa paling banyak?"])).toEqual([]);
    });

    it("does not read the names of points as numbers", () => {
      const spec = {
        kind: "triangle",
        points: ["P1", "P2", "P3"],
        sides: [{ label: "x" }],
      };
      expect(check(spec, [])).toEqual([]);
    });
  });

  it.each<[string, unknown]>([
    [
      "a label that says another length than the one drawn",
      { kind: "circle", radius: { length: 7, label: "14 cm" } },
    ],
    [
      "sides that make no triangle",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: [{ length: 1 }, { length: 2 }, { length: 9 }],
      },
    ],
    [
      "angles of a triangle that do not add to 180",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        angles: [{ degrees: 60 }, { degrees: 60 }, { degrees: 70 }],
      },
    ],
    [
      "two angles that leave nothing for the third",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        angles: [{ degrees: 100 }, { degrees: 90 }],
      },
    ],
    [
      "a right angle whose sides break Pythagoras",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: [{ length: 6 }, { length: 8 }, { length: 11 }],
        rightAngleAt: "B",
      },
    ],
    [
      "a right angle given as another size",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        angles: [{}, { degrees: 60 }],
        rightAngleAt: "B",
      },
    ],
    [
      "a right angle at a point that is not there",
      { kind: "triangle", points: ["A", "B", "C"], rightAngleAt: "D" },
    ],
    [
      "equal sides of different length",
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: [{ length: 5 }, { length: 6 }],
        equalSides: [0, 1],
      },
    ],
    [
      "a rectangle with unequal opposite sides",
      {
        kind: "quadrilateral",
        shape: "rectangle",
        points: ["A", "B", "C", "D"],
        sides: [{ length: 8 }, { length: 5 }, { length: 9 }],
      },
    ],
    [
      "a square with unequal sides",
      {
        kind: "quadrilateral",
        shape: "square",
        points: ["A", "B", "C", "D"],
        sides: [{ length: 8 }, { length: 5 }],
      },
    ],
    [
      "a kite with unequal neighbouring sides",
      {
        kind: "quadrilateral",
        shape: "kite",
        points: ["A", "B", "C", "D"],
        sides: [{ length: 5 }, { length: 6 }],
      },
    ],
    [
      "a radius and a diameter that disagree",
      { kind: "circle", radius: { length: 7 }, diameter: { length: 15 } },
    ],
    [
      "a percentage pie that is not 100",
      {
        kind: "pie_chart",
        unit: "%",
        slices: [
          { label: "a", value: 50 },
          { label: "b", value: 40 },
        ],
      },
    ],
    [
      "a degree pie that is not 360",
      {
        kind: "pie_chart",
        unit: "°",
        slices: [
          { label: "a", value: 90 },
          { label: "b", value: 90 },
        ],
      },
    ],
    [
      "slices that do not add to the total",
      {
        kind: "pie_chart",
        total: 40,
        slices: [
          { label: "a", value: 10 },
          { label: "b", value: 20 },
        ],
      },
    ],
    [
      "a point outside the plane",
      { kind: "coordinate", x: [0, 5], y: [0, 5], points: [{ x: 7, y: 1 }] },
    ],
    [
      "a mark outside the number line",
      { kind: "number_line", min: 0, max: 5, step: 1, points: [{ value: 9 }] },
    ],
  ])("catches %s", (_name, spec) => {
    expect(check(spec, STEM).length).toBeGreaterThan(0);
  });
});

// A figure the teacher relabelled keeps no drawn size: the label is the size.
describe("checkFigure reads a size from a bare label", () => {
  const source = ["3 6 8 10 20 50 60 80 100 120 1 m"];
  it("refuses an impossible right triangle and an angle sum over 180", () => {
    expect(
      check(
        {
          kind: "triangle",
          points: ["A", "B", "C"],
          rightAngleAt: "B",
          sides: [{ label: "6 cm" }, { label: "8 cm" }, { label: "20 cm" }],
        },
        source,
      ),
    ).not.toEqual([]);
    expect(
      check(
        {
          kind: "triangle",
          points: ["A", "B", "C"],
          angles: [{ label: "60°" }, { label: "60°" }, { label: "120°" }],
        },
        source,
      ),
    ).toContain("Jumlah sudut segitiga harus 180°.");
  });

  it("refuses a diameter that is not twice the radius", () => {
    expect(
      check(
        { kind: "circle", radius: { label: "10 cm" }, diameter: { label: "50 cm" } },
        source,
      ),
    ).toContain("Diameter harus dua kali jari-jari.");
  });

  it("does not read angles that are only numbered as degrees", () => {
    expect(
      check(
        {
          kind: "triangle",
          points: ["A", "B", "C"],
          angles: [{ label: "1" }, { label: "2" }, { label: "3" }],
        },
        ["Perhatikan sudut 1, 2, dan 3."],
      ),
    ).toEqual([]);
  });

  it("does not compare sizes written in different units", () => {
    expect(
      check(
        { kind: "circle", radius: { label: "50 cm" }, diameter: { label: "1 m" } },
        source,
      ),
    ).toEqual([]);
  });
});

describe("the hypotenuse a question names", () => {
  const MISPLACED = "Panjang sisi miring pada gambar tidak sesuai dengan soal.";
  const ROOF =
    "Jika sisi terpanjang (hipotenusa) pada atap itu berukuran $9\\,\\text{m}$, berapa sisi pendeknya?";
  const found = (sides: string[], stem: string, rightAngleAt = "B") =>
    check(
      {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: sides.map((label) => ({ label })),
        rightAngleAt,
      },
      [stem],
    ).includes(MISPLACED);

  // Sides are AB, BC and CA: with the right angle at B the hypotenuse is CA, at C it is AB.
  it.each<[string, string[], string, string?]>([
    ["on a leg", ["x", "9 m", "y"], ROOF],
    ["on a leg of a triangle turned round", ["x", "9 m", "y"], ROOF, "C"],
    [
      "with another length",
      ["6 cm", "x", "8 cm"],
      "Sisi miringnya 10 cm, kakinya 6 cm dan 8 cm.",
    ],
    [
      "on a leg, with a decimal",
      ["2,5 m", "x", "?"],
      "Hipotenusa segitiga itu adalah 2,5 m.",
    ],
  ])("is refused %s", (_name, sides, stem, at) => {
    expect(found(sides, stem, at)).toBe(true);
  });

  it.each<[string, string[], string, string?]>([
    ["in its place", ["x", "y", "9 m"], ROOF],
    ["in its place, turned round", ["9 m", "x", "y"], ROOF, "C"],
    ["with a decimal", ["x", "?", "2,5 m"], "Hipotenusa segitiga itu adalah 2,5 m."],
    [
      "asked for from two legs",
      ["3 cm", "4 cm", "x"],
      "Tentukan panjang sisi miring segitiga dengan kaki 3 cm dan 4 cm.",
    ],
    [
      "asked for from two sizes",
      ["13 cm", "14 cm", "x"],
      "Hitung sisi miring segitiga siku-siku berukuran 13 cm dan 14 cm.",
    ],
    [
      "asked for before the legs",
      ["3 cm", "4 cm", "x"],
      "Berapa sisi miringnya? Kaki segitiga 3 cm dan 4 cm.",
    ],
    [
      "when the question names a leg",
      ["x", "9 m", "y"],
      "Salah satu sisi siku-sikunya 9 m.",
    ],
    [
      "when the drawing leaves it out",
      ["6 cm", "x", "y"],
      "Sisi miring 10 cm dan alas 6 cm.",
    ],
  ])("is accepted %s", (_name, sides, stem, at) => {
    expect(found(sides, stem, at)).toBe(false);
  });

  it("is not looked for without a right angle", () => {
    const open = {
      kind: "triangle",
      points: ["A", "B", "C"],
      sides: [{}, { label: "9 m" }, {}],
    };
    expect(check(open, [ROOF])).not.toContain(MISPLACED);
  });
});
