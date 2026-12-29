import { describe, expect, it } from "vitest";
import { FIGURE_SAMPLES } from "../samples";
import { assertPdfSafe } from "../scene";
import { layoutQuadrilateral } from "./quadrilateral";
import { layoutTriangle } from "./triangle";
import { parsed, testSamples, textsOf } from "./test-support";

describe("triangles and quadrilaterals", () => {
  testSamples("triangle", ["triangle", "isosceles"], layoutTriangle);
  testSamples(
    "quadrilateral",
    ["square", "rectangle", "trapezoid", "parallelogram", "rhombus", "kite"],
    layoutQuadrilateral,
  );

  it("writes every label of the spec", () => {
    const scene = layoutTriangle(parsed("triangle", FIGURE_SAMPLES.triangle));
    expect(textsOf(scene)).toEqual(
      expect.arrayContaining(["A", "B", "C", "6 cm", "8 cm", "x"]),
    );
  });

  it("draws a right triangle to scale", () => {
    const scene = layoutTriangle(parsed("triangle", FIGURE_SAMPLES.triangle));
    const outline = scene.nodes[0];
    if (outline.t !== "path") throw new Error("expected the outline first");
    const [ax, ay, bx, by, cx, cy] = (outline.d.match(/-?[\d.]+/g) ?? []).map(Number);
    const ab = Math.hypot(bx - ax, by - ay);
    const bc = Math.hypot(cx - bx, cy - by);
    expect(bc / ab).toBeCloseTo(8 / 6, 2);
    // The angle at B is right.
    expect((ax - bx) * (cx - bx) + (ay - by) * (cy - by)).toBeCloseTo(0, -1);
  });

  it("still draws sides that make no triangle, as a plain shape", () => {
    const scene = layoutTriangle(
      parsed("triangle", {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: [{ length: 1 }, { length: 2 }, { length: 9 }],
      }),
    );
    assertPdfSafe(scene);
    expect(scene.nodes.length).toBeGreaterThan(0);
  });
});
