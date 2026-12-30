// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const signOutAction = vi.fn();
vi.mock("@/features/auth/actions/actions", () => ({
  signOutAction: (...args: unknown[]) => signOutAction(...args) as unknown,
}));

import { SignOutButton } from "./SignOutButton";

afterEach(cleanup);

describe("SignOutButton", () => {
  it("shows the word and submits the sign-out action", async () => {
    signOutAction.mockClear();
    renderWithIntl(<SignOutButton />);
    const button = screen.getByRole("button", { name: "Keluar" });
    expect(button.textContent).toBe("Keluar");

    await userEvent.click(button);

    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it("as an icon keeps its name, its 44 px target and the same action", async () => {
    signOutAction.mockClear();
    renderWithIntl(<SignOutButton iconOnly />);
    const button = screen.getByRole("button", { name: "Keluar" });
    expect(button.textContent).toBe("");
    expect(button.className).toContain("size-11");
    expect(button.getAttribute("type")).toBe("submit");

    await userEvent.click(button);

    expect(signOutAction).toHaveBeenCalledTimes(1);
  });

  it("as an icon shows its name in a tooltip on keyboard focus", async () => {
    renderWithIntl(<SignOutButton iconOnly />);
    expect(screen.queryByTestId("nav-tooltip")).toBeNull();

    await userEvent.tab();

    expect((await screen.findByTestId("nav-tooltip")).textContent).toBe("Keluar");
  });
});
