// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { TabLinks } from "./tab-links";

afterEach(cleanup);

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

  it("stands in a column from md when vertical", () => {
    render(<TabLinks label="Bagian" tabs={tabs} orientation="vertical" />);
    expect(screen.getByRole("list").className).toContain("md:flex-col");
  });
});
