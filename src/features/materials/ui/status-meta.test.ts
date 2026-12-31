import { describe, expect, it } from "vitest";
import { STATUS_META } from "./status-meta";

describe("material status", () => {
  it("spins only while the file is being read", () => {
    const spinning = Object.entries(STATUS_META)
      .filter(([, meta]) => meta.iconClass?.includes("motion-safe:animate-spin"))
      .map(([status]) => status);
    expect(spinning).toEqual(["processing"]);
  });
});
