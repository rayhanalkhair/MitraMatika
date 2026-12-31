// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { renderToString } from "react-dom/server";
import id from "../../../messages/id.json";
import { renderWithIntl } from "@/test/intl";

const signOutAction = vi.fn();
vi.mock("@/features/auth/actions/actions", () => ({
  signOutAction: (...args: unknown[]) => signOutAction(...args) as unknown,
}));

import { TopBar } from "./TopBar";

afterEach(cleanup);

const siti = { name: "Siti Rahma", email: "siti@example.test" };
const avatar = () => screen.getByRole("button", { name: "Akun Siti Rahma" });

describe("TopBar", () => {
  it("shows the curriculum context text and the initials, with no status pill", () => {
    renderWithIntl(<TopBar user={siti} />);
    expect(screen.getByText("Kurikulum Merdeka")).toBeTruthy();
    expect(avatar().textContent).toBe("SR");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("hides the context text on mobile, shows a logo row there and keeps the avatar", () => {
    renderWithIntl(<TopBar user={{ name: null, email: "guru@example.test" }} />);
    expect(screen.getByText("Kurikulum Merdeka").className).toContain("hidden");
    expect(screen.getByText("MitraMatika").className).toContain("md:hidden");
    const button = screen.getByRole("button", { name: "Akun guru" });
    expect(button.textContent).toBe("G");
    expect(button.className).toContain("size-11");
    expect(button.className).not.toContain("hidden");
  });

  it("opens a menu with the identity, Pengaturan and Keluar", async () => {
    renderWithIntl(<TopBar user={siti} />);
    expect(screen.queryByRole("menu")).toBeNull();

    await userEvent.click(avatar());

    const menu = await screen.findByRole("menu");
    expect(menu.textContent).toContain("Siti Rahma");
    expect(menu.textContent).toContain("siti@example.test");
    expect(
      screen.getByRole("group", { name: /Siti Rahma.*siti@example\.test/ }),
    ).toBeTruthy();
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Pengaturan",
      "Keluar",
    ]);
    const settings = screen.getByRole("menuitem", { name: "Pengaturan" });
    expect(settings.getAttribute("href")).toBe("/settings");
  });

  it.each(["click", "keyboard"] as const)("signs out by %s", async (way) => {
    signOutAction.mockClear();
    renderWithIntl(<TopBar user={siti} />);
    await userEvent.click(avatar());
    const item = await screen.findByRole("menuitem", { name: "Keluar" });
    expect(item.getAttribute("type")).toBe("submit");
    expect(item.querySelector("svg")).not.toBeNull();

    if (way === "click") await userEvent.click(item);
    else {
      item.focus();
      await userEvent.keyboard("{Enter}");
    }

    await waitFor(() => {
      expect(signOutAction).toHaveBeenCalledTimes(1);
    });
  });

  it("closes on Escape and gives the focus back to the avatar", async () => {
    renderWithIntl(<TopBar user={siti} />);
    await userEvent.click(avatar());
    await screen.findByRole("menu");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    expect(document.activeElement).toBe(avatar());
  });

  it("offers Keluar without JavaScript, from md up", () => {
    const html = renderToString(
      <NextIntlClientProvider locale="id" messages={id} timeZone="Asia/Jakarta">
        <TopBar user={siti} />
      </NextIntlClientProvider>,
    );
    const fallback = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? "";
    expect(fallback).toContain("Keluar");
    expect(fallback).toContain("<form");
    expect(fallback).toContain("hidden md:block");
  });
});
