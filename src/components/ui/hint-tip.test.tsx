// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { HintTip } from "./hint-tip";

afterEach(cleanup);

const trigger = () => screen.getByRole("button", { name: "Penjelasan: Gaya soal" });

function renderTip() {
  return renderWithIntl(<HintTip label="Gaya soal">Soal cerita atau langsung.</HintTip>);
}

describe("HintTip", () => {
  it("is a 44 px button named after its label, with the text closed", () => {
    renderTip();
    expect(trigger().getAttribute("type")).toBe("button");
    expect(trigger().className).toContain("size-11");
    expect(screen.queryByText("Soal cerita atau langsung.")).toBeNull();
  });

  it("opens on click, closes on Escape and gives the focus back", async () => {
    renderTip();
    await userEvent.click(trigger());
    expect(await screen.findByRole("dialog", { name: "Gaya soal" })).toBeTruthy();
    expect(screen.getByText("Soal cerita atau langsung.")).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(document.activeElement).toBe(trigger());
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
    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
