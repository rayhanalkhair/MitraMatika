// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { PageContainer } from "./PageContainer";

afterEach(cleanup);

describe("PageContainer", () => {
  it("fills the window: side padding only, no max width", () => {
    const { container } = render(<PageContainer>x</PageContainer>);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).not.toContain("max-w-");
    expect(el.className).toContain("w-full");
    expect(el.className).toContain("min-w-0");
    expect(el.className).toContain("px-4");
    expect(el.className).toContain("sm:px-8");
  });

  it("merges a className and adds no landmark", () => {
    const { container } = render(<PageContainer className="extra">x</PageContainer>);
    expect((container.firstElementChild as HTMLElement).className).toContain("extra");
    expect(container.querySelector("main, header, nav, aside, section")).toBeNull();
  });
});
