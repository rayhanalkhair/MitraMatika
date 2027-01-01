// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TabLinks } from "./tab-links";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const tabs = [
  { href: "/x?tab=a", label: "Akun", current: true },
  { href: "/x?tab=b", label: "Persetujuan", current: false, badge: 2 },
  { href: "/x?tab=c", label: "Bahasa", current: false, badge: 0 },
];

describe("TabLinks", () => {
  it("is a named nav of links, the current one marked", () => {
    render(<TabLinks label="Bagian" tabs={tabs} />);
    const nav = screen.getByRole("navigation", { name: "Bagian" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => [link.getAttribute("href"), link.getAttribute("aria-current")]),
    ).toEqual([
      ["/x?tab=a", "page"],
      ["/x?tab=b", null],
      ["/x?tab=c", null],
    ]);
  });

  it("counts on a badge, and shows none for zero", () => {
    render(<TabLinks label="Bagian" tabs={tabs} />);
    expect(screen.getByRole("link", { name: "Persetujuan 2" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Bahasa" })).toBeTruthy();
  });

  it("brings the current tab into a row too narrow for all of them", () => {
    // A row of 200 px; every tab is 100 px wide.
    const widths = (property: "clientWidth" | "offsetWidth", width: number) =>
      vi.spyOn(HTMLElement.prototype, property, "get").mockReturnValue(width);
    widths("clientWidth", 200);
    widths("offsetWidth", 100);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      const index = tabs.findIndex((tab) => tab.href === this.getAttribute("href"));
      return 16 + Math.max(index, 0) * 100;
    });
    const at = (href: string) => (
      <TabLinks
        label="Bagian"
        tabs={tabs.map((tab) => ({ ...tab, current: tab.href === href }))}
      />
    );
    const { rerender } = render(at("/x?tab=c"));
    const row = screen.getByRole("list");
    expect(row.scrollLeft).toBe(150);
    rerender(at("/x?tab=b"));
    expect(row.scrollLeft).toBe(50);
  });

  it("stands in a column from md when vertical", () => {
    render(<TabLinks label="Bagian" tabs={tabs} orientation="vertical" />);
    expect(screen.getByRole("list").className).toContain("md:flex-col");
  });
});
