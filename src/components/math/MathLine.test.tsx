// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { MathLine } from "./MathLine";

afterEach(cleanup);

describe("MathLine", () => {
  const line = (text: string, className?: string) =>
    render(<MathLine text={text} className={className} />).container
      .firstElementChild as HTMLElement;

  it("sets a display formula inline and keeps no line break", () => {
    const el = line("Perhatikan.\n\n$$x^2$$\n\nBerapa x?");
    expect(el.textContent).toContain("Perhatikan. ");
    expect(el.querySelector(".katex")).not.toBeNull();
    expect(el.querySelector(".katex-display")).toBeNull();
  });

  // Text that cannot wrap is cut through a formula, without an ellipsis.
  it("cuts between words or formulas, never inside one", () => {
    const el = line("Titik $(0, 12)$");
    expect(el.className).toContain("line-clamp-1");
    expect(el.className).not.toContain("nowrap");
    expect(el.style.whiteSpace).toBe("pre-wrap");
  });

  it("takes the look of its place", () => {
    expect(line("Titik A", "font-semibold").className).toContain("font-semibold");
  });
});
