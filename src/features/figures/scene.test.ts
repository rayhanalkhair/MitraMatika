import { describe, expect, it } from "vitest";
import {
  arcPath,
  assertPdfSafe,
  line,
  polygonPath,
  SCENE_NODE_TYPES,
  textNode,
  tickMarks,
  type FigureScene,
} from "./scene";

describe("scene primitives", () => {
  it("is limited to what react-pdf draws", () => {
    expect([...SCENE_NODE_TYPES].sort()).toEqual([
      "circle",
      "g",
      "line",
      "path",
      "rect",
      "text",
    ]);
  });

  it("writes a closed polygon as path data", () => {
    expect(
      polygonPath([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 0, y: 10.123456 },
      ]),
    ).toBe("M 0 0 L 10 0 L 0 10.12 Z");
  });

  it("writes an arc as path data, not as a marker", () => {
    // From 0 to 90 degrees, anticlockwise on screen (y grows downwards).
    expect(arcPath({ x: 50, y: 50 }, 10, 0, 90)).toBe("M 60 50 A 10 10 0 0 0 50 40");
    expect(arcPath({ x: 0, y: 0 }, 10, 0, 270)).toContain("A 10 10 0 1 0");
  });

  it("marks equal sides with short strokes across the side", () => {
    const marks = tickMarks({ x: 0, y: 0 }, { x: 100, y: 0 }, 2);
    expect(marks).toHaveLength(2);
    for (const mark of marks) {
      expect(mark.t).toBe("line");
      if (mark.t === "line") {
        expect(mark.x1).toBeCloseTo(mark.x2);
        expect(Math.abs(mark.y2 - mark.y1)).toBeGreaterThan(0);
      }
    }
  });

  it("refuses a scene with a node outside the set or a number that is not finite", () => {
    const scene: FigureScene = {
      width: 100,
      height: 100,
      nodes: [line({ x: 0, y: 0 }, { x: 1, y: 1 }), textNode({ x: 0, y: 0 }, "a")],
    };
    expect(() => {
      assertPdfSafe(scene);
    }).not.toThrow();
    expect(() => {
      assertPdfSafe({ ...scene, nodes: [{ t: "marker" } as never] });
    }).toThrow();
    expect(() => {
      assertPdfSafe({
        ...scene,
        nodes: [{ t: "g", children: [line({ x: Number.NaN, y: 0 }, { x: 1, y: 1 })] }],
      });
    }).toThrow();
  });
});
