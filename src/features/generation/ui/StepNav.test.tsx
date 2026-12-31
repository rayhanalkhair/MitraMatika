// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { StepNav } from "./StepNav";

afterEach(cleanup);

describe("StepNav motion", () => {
  it("fills the line to the step, and keeps each line in place so it can move", () => {
    const { container } = renderWithIntl(<StepNav step="questions" onOpen={vi.fn()} />);
    const fills = [...container.querySelectorAll("[data-connector] > span")];
    expect(fills.map((fill) => fill.classList.contains("scale-x-100"))).toEqual([
      true,
      false,
    ]);
    for (const fill of fills) expect(fill.classList.contains("motion-line")).toBe(true);
  });
});
