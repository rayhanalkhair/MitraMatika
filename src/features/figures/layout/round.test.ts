import { describe } from "vitest";
import { layoutAngle } from "./angle";
import { layoutCircle } from "./circle";
import { testSamples } from "./test-support";

describe("circles and angles", () => {
  testSamples("circle", ["circle", "sector", "chord"], layoutCircle);
  testSamples("angle", ["angle"], layoutAngle);
});
