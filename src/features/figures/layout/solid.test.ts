import { describe, expect, it } from "vitest";
import { FIGURE_SAMPLES } from "../samples";
import { layoutSolid } from "./solid";
import { parsed, testSamples, textsOf } from "./test-support";

describe("solids", () => {
  testSamples(
    "solid",
    ["cube", "cuboid", "prism", "pyramid", "cylinder", "cone", "sphere"],
    layoutSolid,
  );

  it("writes every measure of a cuboid", () => {
    const scene = layoutSolid(parsed("solid", FIGURE_SAMPLES.cuboid));
    expect(textsOf(scene)).toEqual(expect.arrayContaining(["10 cm", "4 cm", "6 cm"]));
  });
});
