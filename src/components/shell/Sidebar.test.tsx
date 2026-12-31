// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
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
    // The group's name is for screen readers only, in the wide menu too.
    expect(within(nav).getByText("Menu utama").className).toBe("sr-only");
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
  const menuButton = () =>
    within(screen.getByRole("banner")).getByRole("button", { name: /menu$/ });

  it("has no button of its own: the top bar's changes it", () => {
    shell("full");
    expect(within(sidebarNav()!).queryByRole("button")).toBeNull();
    expect(menuButton().getAttribute("aria-label")).toBe("Ciutkan menu");
    // The phone has its own navigation at the bottom.
    expect(menuButton().className.split(" ")).toEqual(
      expect.arrayContaining(["hidden", "md:inline-flex"]),
    );
  });

  it("shows icons only, with every item named", () => {
    shell("icons");
    const nav = sidebarNav()!;
    expect(nav.className).toContain("w-16");
    expect(within(nav).getAllByRole("link")).toHaveLength(8);
    expect(within(nav).getByRole("link", { name: "Bank Soal" })).toBeTruthy();
    expect(within(nav).getByText("Bank Soal").className).toContain("opacity-0");
    expect(within(nav).getByRole("list", { name: "Menu utama" })).toBeTruthy();
    expect(within(nav).getByText("Menu utama").className).toBe("sr-only");
    expect(within(nav).queryByRole("img")).toBeNull();
    expect(menuButton().getAttribute("aria-label")).toBe("Sembunyikan menu");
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

  it("cycles full, icons, hidden and full again on the same button, which keeps focus", async () => {
    shell("full");
    const button = menuButton();

    await userEvent.click(button);

    expect(sidebarNav()!.className).toContain("w-16");
    expect(button.getAttribute("aria-label")).toBe("Sembunyikan menu");
    expect(document.cookie).toContain("mm_sidebar=icons");

    await userEvent.keyboard("{Enter}");

    expect(sidebarNav()).toBeNull();
    expect(button.getAttribute("aria-label")).toBe("Tampilkan menu");
    expect(document.cookie).toContain("mm_sidebar=hidden");

    await userEvent.keyboard("{Enter}");

    expect(sidebarNav()!.className).toContain("w-72");
    expect(button.getAttribute("aria-label")).toBe("Ciutkan menu");
    expect(document.cookie).toContain("mm_sidebar=full");
    expect(menuButton()).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  it("does not take focus on the first paint", () => {
    shell("hidden");
    expect(document.activeElement).toBe(document.body);
  });

  it("animates one and the same menu through every state, but not under reduced motion", async () => {
    shell("full");
    const nav = sidebarNav()!;
    const link = within(nav).getByRole("link", { name: "Bank Soal" });
    expect(nav.className).toContain("transition-[width,visibility]");
    expect(nav.className).toContain("motion-reduce:transition-none");

    await userEvent.click(menuButton());
    expect(within(nav).getByRole("link", { name: "Bank Soal" })).toBe(link);

    // Hidden: still there to close smoothly, but out of reach.
    await userEvent.click(menuButton());
    expect(nav.isConnected).toBe(true);
    expect(nav.className.split(" ")).toEqual(
      expect.arrayContaining(["w-0", "invisible"]),
    );
    expect(nav.hasAttribute("inert")).toBe(true);
    expect(sidebarNav()).toBeNull();

    await userEvent.click(menuButton());
    expect(sidebarNav()).toBe(nav);
    expect(nav.hasAttribute("inert")).toBe(false);
  });

  it("has a head as tall as the top bar, with the same line under it", () => {
    shell("full");
    const head = within(sidebarNav()!).getByText("MitraMatika").parentElement!;
    const bar = screen.getByRole("banner").className;
    expect(bar).toContain("md:h-16");
    expect(head.className.split(" ")).toEqual(
      expect.arrayContaining(["h-16", "border-b"]),
    );
  });
});
