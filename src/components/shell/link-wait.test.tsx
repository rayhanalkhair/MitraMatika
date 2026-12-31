// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Calculator } from "lucide-react";
import { renderWithIntl } from "@/test/intl";
import { AccountMenu } from "./AccountMenu";
import { NavItem } from "./NavItem";

const link = vi.hoisted(() => ({ pending: false }));
vi.mock("next/link", async (actual) => ({
  ...(await actual<typeof import("next/link")>()),
  useLinkStatus: () => link,
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/home" }));
vi.mock("@/features/auth/actions/actions", () => ({ signOutAction: vi.fn() }));

afterEach(() => {
  cleanup();
  link.pending = false;
});

const item = (
  <NavItem
    item={{
      href: "/solve",
      labelKey: "selesaikan",
      icon: Calculator,
      group: "main",
      mobileBottomNav: true,
    }}
    orientation="vertical"
  />
);
const spinner = (inside: Element) => inside.querySelector(".motion-safe\\:animate-spin");

describe("a link that is waiting for its page", () => {
  it("shows nothing of it while the page is there", () => {
    renderWithIntl(item);
    expect(spinner(screen.getByRole("link"))).toBeNull();
  });

  it("gives its icon's place to a late spinner, without changing its name", () => {
    link.pending = true;
    renderWithIntl(item);
    const wait = spinner(screen.getByRole("link", { name: "Selesaikan" }))!;
    expect(wait.closest(".motion-wait-in")).not.toBeNull();
    expect(screen.getByRole("link").querySelector(".motion-wait-out")).not.toBeNull();
  });

  it("stays on screen in the account menu until the page arrives", async () => {
    renderWithIntl(<AccountMenu user={{ name: "Sari", email: "sari@example.test" }} />);
    // The mocked status does not re-render anything, so it is set before the menu opens.
    link.pending = true;
    await userEvent.click(screen.getByRole("button", { name: "Akun Sari" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Pengaturan" }));
    expect(spinner(screen.getByRole("menuitem", { name: "Pengaturan" }))).not.toBeNull();
  });
});
