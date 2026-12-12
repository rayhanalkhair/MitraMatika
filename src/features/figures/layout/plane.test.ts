import { describe, expect, it } from "vitest";
import { layoutCoordinate } from "./coordinate";
import { layoutNumberLine } from "./number-line";
import { flatten, parsed, testSamples } from "./test-support";

describe("coordinate planes and number lines", () => {
  testSamples("coordinate", ["coordinate", "shaded"], layoutCoordinate);
  testSamples("number_line", ["number_line"], layoutNumberLine);

  it("clips a function to the window", () => {
    const scene = layoutCoordinate(
      parsed("coordinate", {
        kind: "coordinate",
        x: [-2, 2],
        y: [-2, 2],
        functions: [{ type: "linear", m: 10, c: 0 }],
      }),
    );
    for (const node of flatten(scene.nodes)) {
      if (node.t !== "path") continue;
      for (const value of (node.d.match(/-?[\d.]+/g) ?? []).map(Number)) {
        expect(value).toBeGreaterThanOrEqual(-1);
        expect(value).toBeLessThanOrEqual(Math.max(scene.width, scene.height));
      }
    }
  });
});
