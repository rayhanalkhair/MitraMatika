// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { holdAnimations } from "@/test/animations";
import { Collapse } from "./collapse";

let held: ReturnType<typeof holdAnimations> | undefined;
afterEach(() => {
  cleanup();
  held?.restore();
  held = undefined;
});

const fold = (open: boolean, unmount = false) => (
  <Collapse id="fold" open={open} unmount={unmount}>
    <button type="button">Isi</button>
  </Collapse>
);
const root = () => document.getElementById("fold")!;
const inside = () => screen.queryByText("Isi");

describe("Collapse", () => {
  it("shows open content, and does not animate what is open from the start", () => {
    render(fold(true));
    expect(root().hidden).toBe(false);
    expect(root().hasAttribute("data-moved")).toBe(false);
    expect(root().firstElementChild?.hasAttribute("inert")).toBe(false);
  });

  it("hides closed content at once where nothing animates", () => {
    const { rerender } = render(fold(true));
    rerender(fold(false));
    expect(root().hidden).toBe(true);
    expect(inside()).not.toBeNull();
  });

  it("removes unmounting content at once where nothing animates", () => {
    const { rerender } = render(fold(true, true));
    rerender(fold(false, true));
    expect(inside()).toBeNull();
  });

  it("keeps content that is leaving in sight but out of reach", async () => {
    held = holdAnimations();
    const { rerender } = render(fold(true, true));
    rerender(fold(false, true));
    expect(root().hidden).toBe(false);
    expect(root().hasAttribute("data-closed")).toBe(true);
    expect(root().firstElementChild?.hasAttribute("inert")).toBe(true);
    await act(async () => {
      held!.finish();
      await Promise.resolve();
    });
    expect(root().hidden).toBe(true);
    expect(inside()).toBeNull();
  });

  it("obeys a second press while it is still closing", async () => {
    held = holdAnimations();
    const { rerender } = render(fold(true, true));
    rerender(fold(false, true));
    rerender(fold(true, true));
    await act(async () => {
      held!.finish();
      await Promise.resolve();
    });
    expect(root().hidden).toBe(false);
    expect(root().firstElementChild?.hasAttribute("inert")).toBe(false);
    expect(inside()).not.toBeNull();
  });
});
