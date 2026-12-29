import { describe, expect, it } from "vitest";
import { normalizeFigure } from "./normalize";
import { FIGURE_SAMPLES } from "./samples";
import { parseFigure } from "./spec";

const read = (figure: unknown) => {
  const parsed = parseFigure(normalizeFigure(figure));
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.spec;
};

const triangle = (extra: object) => ({
  kind: "triangle",
  points: ["A", "B", "C"],
  ...extra,
});

describe("normalizeFigure", () => {
  it.each(Object.entries(FIGURE_SAMPLES))(
    "leaves the %s sample as it is",
    (_, sample) => {
      expect(normalizeFigure(sample)).toEqual(sample);
    },
  );

  it("reads a measure given as a string or a number", () => {
    expect(read(triangle({ sides: ["6 cm", 8, "x"] }))).toMatchObject({
      sides: [{ length: 6, label: "6 cm" }, { length: 8 }, { label: "x" }],
    });
    expect(normalizeFigure(triangle({ sides: [8] }))).toMatchObject({
      sides: [{ length: 8 }],
    });
    expect(read({ kind: "circle", radius: "7 cm", diameter: null })).toEqual({
      kind: "circle",
      radius: { length: 7, label: "7 cm" },
    });
    expect(
      read({ kind: "solid", shape: "cuboid", length: "2,5 m", width: 0, height: "t" }),
    ).toEqual({
      kind: "solid",
      shape: "cuboid",
      length: { length: 2.5, label: "2,5 m" },
      width: {},
      height: { label: "t" },
    });
  });

  it("reads a length given as a string", () => {
    const sides = [
      { length: "6" },
      { length: "7,5 cm", label: "a" },
      { length: "1.200 m" },
    ];
    expect(read(triangle({ sides }))).toMatchObject({
      sides: [
        { length: 6 },
        { length: 7.5, label: "a" },
        { length: 1200, label: "1.200 m" },
      ],
    });
  });

  it("writes a size given with its unit on the part that has no label", () => {
    const sides = [{ length: "6 cm" }, { length: "8 cm", label: "" }, { length: "10" }];
    expect(read(triangle({ sides }))).toMatchObject({
      sides: [{ length: 6, label: "6 cm" }, { length: 8, label: "8 cm" }, { length: 10 }],
    });
    expect(
      (read(triangle({ sides })) as { sides: object[] }).sides[2],
    ).not.toHaveProperty("label");
    const angles = [{ degrees: "90°" }, { degrees: "30 derajat" }, { degrees: "60" }];
    expect(read(triangle({ angles }))).toMatchObject({
      angles: [
        { degrees: 90, label: "90°" },
        { degrees: 30, label: "30 derajat" },
        { degrees: 60 },
      ],
    });
  });

  it("keeps an unknown length as the label only", () => {
    const sides = [{ length: "x" }, { length: "?", label: "AC" }, { length: -3 }];
    expect(read(triangle({ sides }))).toMatchObject({
      sides: [{ label: "x" }, { label: "AC" }, {}],
    });
    expect(read(triangle({ sides: [{ length: 0, label: 5 }] }))).toMatchObject({
      sides: [{ label: "5" }],
    });
  });

  it("reads angles the same way", () => {
    const angles = [{ degrees: "90°" }, { degrees: "?" }, { degrees: 0, label: 2 }];
    expect(read(triangle({ angles }))).toMatchObject({
      angles: [{ degrees: 90 }, { label: "?" }, { label: "2" }],
    });
    expect(read(triangle({ angles: ["50°", 60, "x"] }))).toMatchObject({
      angles: [{ degrees: 50, label: "50°" }, { degrees: 60 }, { label: "x" }],
    });
    const parallelogram = {
      kind: "quadrilateral",
      shape: "parallelogram",
      points: ["A", "B", "C", "D"],
    };
    expect(read({ ...parallelogram, angle: "60°" })).toMatchObject({ angle: 60 });
    expect(read({ ...parallelogram, angle: "?" })).toEqual(parallelogram);
  });

  it("puts sides and angles keyed by name in the order of the points", () => {
    expect(
      read(triangle({ sides: { BC: "8 cm", BA: "6 cm" }, angles: { C: "30°" } })),
    ).toMatchObject({
      sides: [
        { length: 6, label: "6 cm" },
        { length: 8, label: "8 cm" },
      ],
      angles: [{}, {}, { degrees: 30, label: "30°" }],
    });
    expect(
      read({
        kind: "quadrilateral",
        shape: "rectangle",
        points: ["K", "L", "M", "N"],
        sides: { NK: "5 m", KL: "12 m" },
        diagonals: { LN: "13 m" },
      }),
    ).toMatchObject({
      sides: [{ length: 12 }, {}, {}, { length: 5 }],
      diagonals: [{}, { length: 13 }],
    });
  });

  it("reads where the right angle is", () => {
    for (const [given, point] of [
      [1, "B"],
      ["sudut B", "B"],
      ["∠ABC", "B"],
      ["\\angle BCA", "C"],
    ] as const) {
      expect(read(triangle({ rightAngleAt: given }))).toMatchObject({
        rightAngleAt: point,
      });
    }
    expect(read(triangle({ rightAngleAt: false }))).not.toHaveProperty("rightAngleAt");
  });

  it("does not draw a right angle whose corner was not named", () => {
    expect(parseFigure(normalizeFigure(triangle({ rightAngleAt: true }))).ok).toBe(false);
  });

  it("reads a right triangle only when its right angle names a corner", () => {
    const right = (extra: object) => ({
      ...triangle(extra),
      kind: "right_triangle",
    });
    for (const [given, point] of [
      ["B", "B"],
      [2, "C"],
      ["sudut A", "A"],
    ] as const) {
      expect(read(right({ rightAngleAt: given }))).toMatchObject({
        kind: "triangle",
        rightAngleAt: point,
      });
    }
    for (const extra of [
      {},
      { rightAngleAt: true },
      { rightAngleAt: false },
      { rightAngleAt: null },
      { rightAngleAt: "D" },
      { rightAngleAt: 7 },
    ]) {
      expect(parseFigure(normalizeFigure(right(extra))).ok, JSON.stringify(extra)).toBe(
        false,
      );
    }
  });

  it("reads equal sides by name", () => {
    expect(read(triangle({ equalSides: ["AB", "CB"] }))).toMatchObject({
      equalSides: [0, 1],
    });
    expect(read(triangle({ equalSides: false }))).not.toHaveProperty("equalSides");
  });

  it("reads points given as objects", () => {
    expect(
      read({ kind: "triangle", points: [{ label: "P" }, { name: "Q" }, "R"] }),
    ).toMatchObject({ points: ["P", "Q", "R"] });
  });

  it("reads another word for the kind", () => {
    const points = ["A", "B", "C"];
    for (const figure of [
      { type: "triangle", points },
      { kind: "right_triangle", points, rightAngleAt: "B" },
      { kind: "segitiga", points },
    ]) {
      expect(read(figure).kind).toBe("triangle");
    }
    expect(read({ kind: "rhombus", points: ["A", "B", "C", "D"] })).toMatchObject({
      kind: "quadrilateral",
      shape: "rhombus",
    });
  });

  it("works out the ranges of a plane from what is on it", () => {
    expect(
      read({
        kind: "coordinate",
        points: [{ x: 2, y: 3, label: 1 }],
        segments: [{ from: { x: 2, y: 3 }, to: { x: 5, y: -2 } }],
      }),
    ).toMatchObject({ x: [-1, 6], y: [-3, 4], points: [{ label: "1" }] });
  });

  it("passes on what it does not understand, for the strict reader to refuse", () => {
    const refused = [
      triangle({ sides: { AB: "6 cm", XY: "8 cm" } }),
      triangle({ sides: { AB: "6 cm", BA: "8 cm" } }),
      triangle({ rightAngleAt: 7 }),
      triangle({ equalSides: ["XY"] }),
      triangle({ sides: [{ length: "panjang sisi yang tidak diketahui" }] }),
      { kind: "triangle", points: ["titik pertama", "B", "C"] },
      { kind: "coordinate", points: [{ x: "dua", y: 1 }] },
      { kind: "coordinate" },
      { kind: "nope" },
    ];
    for (const figure of refused) {
      expect(parseFigure(normalizeFigure(figure)).ok).toBe(false);
    }
  });

  it("never throws", () => {
    const cyclic: Record<string, unknown> = { kind: "triangle" };
    cyclic.sides = [cyclic];
    const hostile = {
      get kind(): string {
        throw new Error("no");
      },
    };
    for (const input of [
      undefined,
      null,
      0,
      "",
      "<svg/>",
      [],
      [null],
      {},
      cyclic,
      hostile,
      { kind: "triangle", points: null, sides: {}, rightAngleAt: 0 },
      { kind: "coordinate", points: [null], segments: [null] },
      { kind: "quadrilateral", points: [1, 2], diagonals: { AC: 1 } },
    ]) {
      expect(() => normalizeFigure(input)).not.toThrow();
    }
  });
});
