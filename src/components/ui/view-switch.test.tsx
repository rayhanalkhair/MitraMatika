// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import { parseView, viewCookieName } from "./view-mode";
import { ViewSwitch } from "./view-switch";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("parseView", () => {
  it("reads the cookie, with cards as the default", () => {
    expect(parseView("list")).toBe("list");
    expect(parseView("card")).toBe("card");
    expect(parseView(undefined)).toBe("card");
    expect(parseView("grid")).toBe("card");
  });
});

describe("ViewSwitch", () => {
  const button = (name: string) => screen.getByRole("button", { name });

  it("marks the view in use", () => {
    renderWithIntl(<ViewSwitch page="bank" view="card" />);
    const group = screen.getByRole("group", { name: "Tampilan" });
    expect(within(group).getAllByRole<HTMLButtonElement>("button")).toHaveLength(2);
    expect(button("Kartu").getAttribute("aria-pressed")).toBe("true");
    expect(button("Daftar").getAttribute("aria-pressed")).toBe("false");
    // Inside a filter form it must never submit it.
    expect((button("Daftar") as HTMLButtonElement).type).toBe("button");
  });

  it("keeps the choice for this page in a cookie and reads the page again", async () => {
    renderWithIntl(<ViewSwitch page="bank" view="card" />);
    await userEvent.click(button("Daftar"));
    expect(document.cookie).toContain(`${viewCookieName("bank")}=list`);
    expect(document.cookie).not.toContain(viewCookieName("materials"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });
});
