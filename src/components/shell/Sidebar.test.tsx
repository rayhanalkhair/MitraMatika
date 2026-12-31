// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));
vi.mock("@/features/auth/actions/actions", () => ({ signOutAction: vi.fn() }));

import { Sidebar } from "./Sidebar";
import { AppShell } from "./AppShell";
import type { SidebarState } from "./sidebar-state";

afterEach(cleanup);

const user = { name: "Siti Rahma", email: "siti@example.test" };

function labelsIn(list: HTMLElement): string[] {
  return within(list)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

describe("Sidebar", () => {
  it("lists the eight live sections under Menu utama", () => {
    renderWithIntl(<Sidebar />);
    const group = screen.getByRole("list", { name: "Menu utama" });
    expect(labelsIn(group)).toEqual([
      "Beranda",
      "Buat Soal",
      "Bank Soal",
      "Selesaikan",
      "Materi Pembelajaran",
      "Penyusun Asesmen",
      "Sampah",
      "Pengaturan",
    ]);
    const hrefs = within(group)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual([
      "/home",
      "/generate",
      "/question-bank",
      "/solve",
      "/materials",
      "/assessment-builder",
      "/trash",
      "/settings",
    ]);
  });

  it("shows no Segera hadir group while no section is coming soon", () => {
    renderWithIntl(<Sidebar />);
    expect(screen.queryByRole("list", { name: "Segera hadir" })).toBeNull();
    expect(screen.queryByText("Segera hadir")).toBeNull();
    expect(screen.queryByText("Segera")).toBeNull();
  });

  it("keeps /more out of the sidebar", () => {
    renderWithIntl(<Sidebar />);
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).not.toContain("/more");
    expect(hrefs).toHaveLength(8);
  });

  it("is 288 px wide and ends with the menu, with no user card", () => {
    renderWithIntl(<Sidebar />);
    const nav = screen.getByRole("navigation", { name: "Menu utama" });
    expect(nav.className).toContain("w-72");
    expect(within(nav).queryByRole("button", { name: "Keluar" })).toBeNull();
    expect(within(nav).queryByRole("img")).toBeNull();
    expect(nav.textContent).not.toContain("@");
  });
});

describe("Sidebar states", () => {
  afterEach(() => {
    document.cookie = "mm_sidebar=; Path=/; Max-Age=0";
  });

  const shell = (sidebar: SidebarState) =>
    renderWithIntl(
      <AppShell user={user} sidebar={sidebar}>
        <p>isi</p>
      </AppShell>,
    );
  const sidebarNav = () => screen.queryByRole("navigation", { name: "Menu utama" });
  const button = (name: string) => screen.getByRole("button", { name });
  const noButton = (name: string) => {
    expect(screen.queryByRole("button", { name })).toBeNull();
  };

  const sidebarButtons = () =>
    within(sidebarNav()!)
      .getAllByRole("button")
      .map((b) => b.getAttribute("aria-label"));

  it("has one button when full, which says it collapses", () => {
    shell("full");
    expect(sidebarButtons()).toEqual(["Ciutkan menu"]);
    noButton("Tampilkan menu");
  });

  it("shows icons only, with every item named and one button, which says it hides", () => {
    shell("icons");
    const nav = sidebarNav()!;
    expect(nav.className).toContain("w-16");
    expect(within(nav).getAllByRole("link")).toHaveLength(8);
    expect(within(nav).getByRole("link", { name: "Bank Soal" })).toBeTruthy();
    expect(within(nav).getByText("Bank Soal").className).toContain("sr-only");
    expect(within(nav).getByRole("list", { name: "Menu utama" })).toBeTruthy();
    expect(within(nav).getByText("Menu utama").className).toContain("sr-only");
    expect(within(nav).queryByRole("img")).toBeNull();
    expect(sidebarButtons()).toEqual(["Sembunyikan menu"]);
  });

  it("draws a different icon on the button for each next step", () => {
    const icon = () =>
      within(sidebarNav()!).getByRole("button").querySelector("svg")!.innerHTML;
    shell("full");
    const collapse = icon();
    cleanup();
    shell("icons");
    expect(icon()).not.toBe(collapse);
  });

  it("shows an item's name in a tooltip on keyboard focus, in icons only", async () => {
    shell("icons");
    const link = screen.getAllByRole("link", { name: "Bank Soal" })[0];
    expect(screen.queryByTestId("nav-tooltip")).toBeNull();
    for (let i = 0; i < 12 && document.activeElement !== link; i += 1) {
      await userEvent.tab();
    }
    expect((await screen.findByTestId("nav-tooltip")).textContent).toBe("Bank Soal");
  });

  it("cycles full, icons, hidden and full again, keeping focus on the next button", async () => {
    shell("full");

    await userEvent.click(button("Ciutkan menu"));

    expect(sidebarNav()!.className).toContain("w-16");
    await waitFor(() => {
      expect(document.activeElement).toBe(button("Sembunyikan menu"));
    });
    expect(document.cookie).toContain("mm_sidebar=icons");

    await userEvent.keyboard("{Enter}");

    expect(sidebarNav()).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(button("Tampilkan menu"));
    });
    expect(document.cookie).toContain("mm_sidebar=hidden");

    await userEvent.keyboard("{Enter}");

    expect(sidebarNav()!.className).toContain("w-72");
    noButton("Tampilkan menu");
    await waitFor(() => {
      expect(document.activeElement).toBe(button("Ciutkan menu"));
    });
    expect(document.cookie).toContain("mm_sidebar=full");
  });

  it("does not take focus on the first paint", () => {
    shell("hidden");
    expect(document.activeElement).toBe(document.body);
  });

  it("animates the width, but not under reduced motion", () => {
    shell("full");
    expect(sidebarNav()!.className).toContain("transition-[width]");
    expect(sidebarNav()!.className).toContain("motion-reduce:transition-none");
  });
});
