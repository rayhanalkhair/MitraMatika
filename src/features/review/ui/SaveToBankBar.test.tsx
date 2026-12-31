// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderWithIntl } from "@/test/intl";

const hook = vi.hoisted(() => ({ save: vi.fn(), pending: false }));
vi.mock("./use-bank-approved", () => ({
  useBankApproved: () => ({ save: hook.save, pending: hook.pending }),
}));

import { ReviewToastProvider } from "./ReviewToasts";
import { SaveToBankBar } from "./SaveToBankBar";

afterEach(cleanup);
beforeEach(() => {
  hook.save.mockReset();
  hook.pending = false;
});

function renderBar(readyCount: number, approveAll?: ReactNode) {
  return renderWithIntl(
    <ReviewToastProvider>
      <SaveToBankBar requestId="r" readyCount={readyCount} approveAll={approveAll} />
    </ReviewToastProvider>,
  );
}

const saveButton = () => screen.getByRole("button", { name: /Simpan ke bank/ });

describe("SaveToBankBar", () => {
  it("puts the approved count inside a 44 px save button", () => {
    renderBar(3);
    const button = saveButton();
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.className).toContain("min-h-11");
    expect(screen.getByText("3 disetujui · Simpan ke bank")).toBeTruthy();
    // The phone label, shown below the sm breakpoint: "ke bank" is hidden from sight only, so the
    // name still says where the questions go.
    const phone = screen.getByText(
      (_, element) =>
        element?.textContent === "Simpan ke bank (3)" &&
        element.className === "sm:hidden",
    );
    expect(screen.getByText("ke bank").className).toBe("sr-only");
    expect(phone).toBeTruthy();
  });

  it("disables the button at zero", () => {
    renderBar(0);
    const button = screen.getByRole("button", { name: "Simpan ke Bank Soal" });
    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("is one row with the approve-all control beside the save button", () => {
    const { container } = renderBar(1, <button type="button">lainnya</button>);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.className).toContain("items-center");
    expect(bar.className).not.toContain("flex-col");
    expect(bar.lastElementChild?.textContent).toBe("lainnya");
  });

  it("has the buttons at the right with nothing drawn behind them", () => {
    const { container } = renderBar(0, <button type="button">lainnya</button>);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar.className).toContain("justify-end");
    expect(bar.className).not.toMatch(/(^| )(bg-|border|shadow|rounded)/);
    const save = screen.getByRole("button", { name: "Simpan ke Bank Soal" });
    expect(save.className).toContain("shadow-card");
    // Faded buttons would let the card under them show through.
    expect(save.className).not.toContain("opacity");
  });

  it("shows a disabled Menyimpan… button while pending", () => {
    hook.pending = true;
    renderBar(2);
    const button = screen.getByRole("button", { name: "Menyimpan…" });
    expect(button.hasAttribute("disabled")).toBe(true);
  });

  it("switches to the pending state on click, before the save has answered", async () => {
    let release!: (value: unknown) => void;
    hook.save.mockReturnValue(new Promise((resolve) => (release = resolve)));
    renderBar(3);
    fireEvent.click(saveButton());
    expect(
      screen.getByRole("button", { name: "Menyimpan…" }).hasAttribute("disabled"),
    ).toBe(true);
    release({ ok: true, saved: 3 });
    await waitFor(() => {
      expect(saveButton()).toBeTruthy();
    });
  });

  it("saves on click and shows a toast with the bank and the assessment builder", async () => {
    hook.save.mockResolvedValue({ ok: true, saved: 2 });
    renderBar(2);
    fireEvent.click(saveButton());
    expect(await screen.findByText("2 soal tersimpan")).toBeTruthy();
    expect(hook.save).toHaveBeenCalledTimes(1);
    const bank = screen.getByRole("link", { name: "Buka Bank Soal" });
    expect(bank.getAttribute("href")).toBe("/question-bank");
    expect(bank.className).toContain("min-h-11");
    const compose = screen.getByRole("link", { name: "Susun asesmen" });
    expect(compose.getAttribute("href")).toBe("/assessment-builder");
  });

  it("says nothing new was saved for saved 0", async () => {
    hook.save.mockResolvedValue({ ok: true, saved: 0 });
    renderBar(1);
    fireEvent.click(saveButton());
    expect(await screen.findByText("Tidak ada soal baru untuk disimpan")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Buka Bank Soal" })).toBeTruthy();
  });

  it("shows an error toast for a generic failure and for a signed-out session", async () => {
    hook.save.mockResolvedValue({ ok: false, reason: "generic" });
    const { unmount } = renderBar(1);
    fireEvent.click(saveButton());
    expect(
      (await screen.findAllByText("Soal belum tersimpan. Coba lagi.")).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Buka Bank Soal" })).toBeNull();
    unmount();

    hook.save.mockResolvedValue({ ok: false, reason: "signed_out" });
    renderBar(1);
    fireEvent.click(saveButton());
    expect(
      (await screen.findAllByText("Sesi berakhir. Masuk lagi untuk melanjutkan.")).length,
    ).toBeGreaterThan(0);
  });

  it("is sticky in normal flow, never fixed, so it cannot cover the last card (B-003)", () => {
    const { container } = renderBar(1);
    const cls = (container.firstElementChild as HTMLElement).className;
    expect(cls).toContain("sticky");
    expect(cls).toContain(
      "bottom-[calc(var(--bottom-nav-h)+env(safe-area-inset-bottom))]",
    );
    expect(cls).toContain("md:bottom-0");
    expect(cls).not.toContain("fixed");
  });
});
