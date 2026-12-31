// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { holdAnimations } from "@/test/animations";
import { renderWithIntl } from "@/test/intl";
import { HintTip } from "./hint-tip";

afterEach(cleanup);

const text = "Soal cerita atau langsung.";
const trigger = () => screen.getByRole("button", { name: "Penjelasan: Gaya soal" });
const tip = () => screen.queryByRole("tooltip");
const shown = () => screen.findByRole("tooltip");
const gone = () =>
  waitFor(() => {
    expect(tip()).toBeNull();
  });

function renderTip() {
  return renderWithIntl(
    <>
      <HintTip label="Gaya soal">{text}</HintTip>
      <p>di luar</p>
    </>,
  );
}

function describedText(): string | null | undefined {
  const id = trigger().getAttribute("aria-describedby");
  return document.getElementById(id ?? "")?.textContent;
}

describe("HintTip", () => {
  it("is a 44 px button named after its label, closed, with no pointer cursor", () => {
    renderTip();
    expect(trigger().getAttribute("type")).toBe("button");
    expect(trigger().className).toContain("size-11");
    expect(trigger().className).toContain("cursor-default");
    expect(tip()).toBeNull();
    expect(screen.getByText(text).closest("[hidden]")).not.toBeNull();
  });

  it("describes the button with the text, closed and open", async () => {
    renderTip();
    expect(describedText()).toBe(text);
    await userEvent.hover(trigger());
    await shown();
    expect(describedText()).toBe(text);
    expect(screen.getAllByText(text)).toHaveLength(1);
  });

  it("shows on hover, stays while the pointer is on the text, and hides on leaving", async () => {
    renderTip();
    await userEvent.hover(trigger());
    const popup = await shown();
    await userEvent.hover(popup);
    expect(tip()).not.toBeNull();
    await userEvent.unhover(popup);
    await userEvent.hover(screen.getByText("di luar"));
    await gone();
  });

  it("is not closed or toggled by a click", async () => {
    renderTip();
    await userEvent.hover(trigger());
    await shown();
    await userEvent.click(trigger());
    await userEvent.click(trigger());
    expect(tip()).not.toBeNull();
  });

  it("shows on keyboard focus, keeps the focus on the button and hides on Escape", async () => {
    renderTip();
    await userEvent.tab();
    expect(await shown()).toBeTruthy();
    expect(document.activeElement).toBe(trigger());
    await userEvent.keyboard("{Escape}");
    await gone();
    expect(document.activeElement).toBe(trigger());
  });

  it("hides when the focus moves on", async () => {
    renderTip();
    await userEvent.tab();
    await shown();
    await userEvent.tab();
    await gone();
  });

  it("shows on a tap and hides on a tap elsewhere", async () => {
    renderTip();
    await userEvent.pointer({ keys: "[TouchA]", target: trigger() });
    expect(await shown()).toBeTruthy();
    await userEvent.pointer({ keys: "[TouchA]", target: screen.getByText("di luar") });
    await gone();
  });

  it("does not submit the form it sits in", async () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => {
      event.preventDefault();
    });
    renderWithIntl(
      <form onSubmit={onSubmit}>
        <HintTip label="Gaya soal">Teks</HintTip>
      </form>,
    );
    trigger().focus();
    await userEvent.keyboard("{Enter}");
    expect(await shown()).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("keeps one element under the description's id while the text is leaving", async () => {
    renderTip();
    await userEvent.tab();
    await shown();
    const id = trigger().getAttribute("aria-describedby")!;
    const held = holdAnimations();
    try {
      await userEvent.keyboard("{Escape}");
      expect(document.querySelectorAll(`[id="${id}"]`)).toHaveLength(1);
      held.finish();
      await gone();
    } finally {
      held.restore();
    }
  });
});
