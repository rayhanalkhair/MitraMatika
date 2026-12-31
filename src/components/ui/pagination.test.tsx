// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { Pagination, pageWindow } from "./pagination";

afterEach(cleanup);

const href = (page: number) => `/things?page=${String(page)}`;

describe("Pagination", () => {
  it("links the pages with the page's own href builder", () => {
    renderWithIntl(
      <Pagination
        label="Halaman barang"
        page={2}
        pageCount={5}
        href={href}
        summary="21–40 dari 90"
      />,
    );
    const nav = screen.getByRole("navigation", { name: "Halaman barang" });
    expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([
      "/things?page=1",
      "/things?page=1",
      "/things?page=2",
      "/things?page=3",
      "/things?page=5",
      "/things?page=3",
    ]);
    expect(
      screen.getByRole("link", { name: "Halaman 2" }).getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("link", { name: "Sebelumnya" }).getAttribute("rel")).toBe(
      "prev",
    );
    expect(screen.getByRole("link", { name: "Berikutnya" }).getAttribute("rel")).toBe(
      "next",
    );
    expect(screen.getByText("21–40 dari 90")).toBeTruthy();
  });

  it("has no navigation for a single page", () => {
    renderWithIntl(
      <Pagination label="Halaman barang" page={1} pageCount={1} href={href} />,
    );
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("windows the page numbers with gaps", () => {
    expect(pageWindow(1, 3)).toEqual([1, 2, 3]);
    expect(pageWindow(5, 10)).toEqual([1, null, 4, 5, 6, null, 10]);
    expect(pageWindow(2, 10)).toEqual([1, 2, 3, null, 10]);
  });
});
