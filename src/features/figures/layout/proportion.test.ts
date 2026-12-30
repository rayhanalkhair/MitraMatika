// A side labelled longer is never drawn shorter; labels in one ratio are drawn in that ratio.
import { describe, expect, it } from "vitest";
import { assertPdfSafe, type FigureScene } from "../scene";
import { flatten, parsed } from "./test-support";
import { layoutQuadrilateral } from "./quadrilateral";
import { layoutSolid } from "./solid";
import { layoutTriangle } from "./triangle";

type Side = string | { length?: number; label?: string } | null;

const measure = (side: Side) => (typeof side === "string" ? { label: side } : side);

function corners(scene: FigureScene) {
  const outline = scene.nodes[0];
  if (outline.t !== "path") throw new Error("expected the outline first");
  const numbers = (outline.d.match(/-?[\d.]+/g) ?? []).map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({
    x: numbers[2 * i],
    y: numbers[2 * i + 1],
  }));
}

const sidesOf = (scene: FigureScene) => {
  const points = corners(scene);
  return points.map((p, i) => {
    const q = points[(i + 1) % points.length];
    return Math.hypot(q.x - p.x, q.y - p.y);
  });
};

const anglesOf = (scene: FigureScene) => {
  const points = corners(scene);
  return points.map((p, i) => {
    const [a, b] = [points[(i + 1) % 3], points[(i + 2) % 3]];
    const u = { x: a.x - p.x, y: a.y - p.y };
    const v = { x: b.x - p.x, y: b.y - p.y };
    const cos = (u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y));
    return (Math.acos(cos) * 180) / Math.PI;
  });
};

function triangle(sides: Side[], extra: object = {}) {
  const scene = layoutTriangle(
    parsed("triangle", {
      kind: "triangle",
      points: ["A", "B", "C"],
      sides: sides.map(measure),
      ...extra,
    }),
  );
  assertPdfSafe(scene);
  return scene;
}

describe("triangle sides in proportion to their labels", () => {
  it.each<[string, Side[], object, number]>([
    ["legs x and 2x", ["x", "2x"], { rightAngleAt: "B" }, 2],
    ["legs 2x and x", ["2x", "x"], { rightAngleAt: "B" }, 0.5],
    ["legs x cm and 3x cm", ["x cm", "3x cm"], { rightAngleAt: "B" }, 3],
    ["legs x and 1/2 x", ["x", "1/2 x"], { rightAngleAt: "B" }, 0.5],
    ["x and 2x with no right angle", ["x", "2x"], {}, 2],
    ["two numbers with no right angle", ["6 cm", "9 cm"], {}, 1.5],
    ["different units", ["1 m", "50 cm"], { rightAngleAt: "B" }, 0.5],
    [
      "labels against lengths the model made up",
      [
        { length: 8, label: "x" },
        { length: 5, label: "2x" },
      ],
      { rightAngleAt: "B" },
      2,
    ],
  ])("draws %s in their ratio", (_name, sides, extra, ratio) => {
    const [ab, bc] = sidesOf(triangle(sides, extra));
    expect(bc / ab).toBeCloseTo(ratio, 1);
  });

  it("keeps the right angle where it is", () => {
    const scene = triangle(["x", "2x"], { rightAngleAt: "A" });
    const [ab, bc] = sidesOf(scene);
    expect(anglesOf(scene)[0]).toBeCloseTo(90, 0);
    expect(bc / ab).toBeCloseTo(2, 1);
  });

  it("draws three sides in one variable to their ratio", () => {
    const [ab, bc, ca] = sidesOf(triangle(["3x", "4x", "5x"]));
    expect(bc / ab).toBeCloseTo(4 / 3, 2);
    expect(ca / ab).toBeCloseTo(5 / 3, 2);
  });

  it("keeps the order when the ratio would leave a sliver", () => {
    const scene = triangle(["x", "12x"], { rightAngleAt: "B" });
    const [ab, bc] = sidesOf(scene);
    expect(bc).toBeGreaterThan(ab * 3);
    expect(Math.min(...anglesOf(scene))).toBeGreaterThanOrEqual(11.9);
  });

  it("keeps the order when the labels make no triangle", () => {
    const [ab, bc, ca] = sidesOf(triangle(["3x", "x", "2x"]));
    expect(ab).toBeGreaterThan(ca);
    expect(ca).toBeGreaterThan(bc);
  });

  it.each<[string, Side[], object, [number, number]]>([
    ["x + 2 longer than x", ["x + 2", "x"], {}, [0, 1]],
    ["2x longer than x beside a number", ["2x", "x", "10 cm"], {}, [0, 1]],
    [
      "2x longer than x beside a number, against the lengths",
      [
        { length: 4, label: "2x" },
        { length: 9, label: "x" },
        { length: 10, label: "10 cm" },
      ],
      {},
      [0, 1],
    ],
    [
      "x + 4 longer than x with a right angle",
      ["x + 4", "x"],
      { rightAngleAt: "B" },
      [0, 1],
    ],
  ])("draws %s", (_name, sides, extra, [longer, shorter]) => {
    const drawn = sidesOf(triangle(sides, extra));
    expect(drawn[longer]).toBeGreaterThan(drawn[shorter] * 1.05);
  });

  it.each<[string, Side[]]>([
    ["two variables", ["x", "y"]],
    ["a number and a variable", ["x", "10 cm"]],
    ["words", ["tangga", "?"]],
  ])("keeps the plain drawing for %s", (_name, sides) => {
    const extra = { rightAngleAt: "B" };
    expect(corners(triangle(sides, extra))).toEqual(corners(triangle([], extra)));
  });
});

function quadrilateral(shape: string, extra: object) {
  const scene = layoutQuadrilateral(
    parsed("quadrilateral", {
      kind: "quadrilateral",
      shape,
      points: ["A", "B", "C", "D"],
      ...extra,
    }),
  );
  assertPdfSafe(scene);
  return scene;
}

const sides = (...list: Side[]) => ({ sides: list.map(measure) });

describe("quadrilaterals in proportion to their labels", () => {
  it("draws a rectangle of x by 2x", () => {
    const [width, height] = sidesOf(quadrilateral("rectangle", sides("x", "2x")));
    expect(height / width).toBeCloseTo(2, 1);
  });

  it("draws a longer x + 3 side longer", () => {
    const [width, height] = sidesOf(quadrilateral("rectangle", sides("x", "x + 3")));
    expect(height).toBeGreaterThan(width);
  });

  it("draws the parallel sides of a trapezoid in order", () => {
    const [bottom, , top] = sidesOf(quadrilateral("trapezoid", sides("x", null, "2x")));
    expect(top / bottom).toBeCloseTo(2, 1);
  });

  it("draws a parallelogram of 2x by x", () => {
    const [base, slant] = sidesOf(quadrilateral("parallelogram", sides("2x", "x")));
    expect(base / slant).toBeCloseTo(2, 1);
  });

  it("draws rhombus diagonals of x and 2x", () => {
    const scene = quadrilateral("rhombus", {
      diagonals: [{ label: "x" }, { label: "2x" }],
    });
    const [a, b, c, d] = corners(scene);
    expect(Math.abs(d.y - b.y) / Math.abs(c.x - a.x)).toBeCloseTo(2, 1);
  });
});

describe("solids in proportion to their labels", () => {
  const front = (figure: object) => {
    const scene = layoutSolid(parsed("solid", { kind: "solid", ...figure }));
    assertPdfSafe(scene);
    const lines = flatten(scene.nodes).flatMap((n) => (n.t === "line" ? [n] : []));
    return lines.map((n) => Math.hypot(n.x2 - n.x1, n.y2 - n.y1));
  };

  it("draws a cuboid front of 2x by x", () => {
    // The first edge is the front bottom; the fourth is the front right.
    const edges = front({
      shape: "cuboid",
      length: { label: "2x" },
      width: { label: "x" },
      height: { label: "x" },
    });
    expect(edges[0] / edges[3]).toBeCloseTo(2, 1);
  });

  it("draws a cylinder whose radius is labelled four times the height", () => {
    const edges = front({
      shape: "cylinder",
      radius: { label: "4x" },
      height: { label: "x" },
    });
    const [radius, height] = [edges[2] ?? 0, edges[0]];
    expect(height / radius).toBeLessThan(1);
  });
});
