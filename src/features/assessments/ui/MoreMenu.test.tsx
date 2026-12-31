// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MoreMenu } from "./MoreMenu";

afterEach(cleanup);

describe("MoreMenu", () => {
  it("fades its panel, and puts it out of reach the moment it closes", async () => {
    render(
      <MoreMenu label="Lainnya">
        <button type="button">Hapus</button>
      </MoreMenu>,
    );
    const toggle = screen.getByRole("button", { name: "Lainnya" });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel.className).toContain("motion-menu");
    expect(panel.hidden).toBe(true);
    expect(panel.hasAttribute("inert")).toBe(true);

    await userEvent.click(toggle);
    expect(panel.hidden).toBe(false);
    expect(panel.hasAttribute("inert")).toBe(false);

    await userEvent.keyboard("{Escape}");
    expect(panel.hidden).toBe(true);
    expect(panel.hasAttribute("inert")).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });
});
