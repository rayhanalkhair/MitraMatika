// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  useJobStatus: vi.fn(),
  recheckOwnQuestionAction: vi.fn(),
  confirmOwnKeyAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/jobs/client/use-job-status", () => ({
  useJobStatus: mocks.useJobStatus,
}));
vi.mock("../actions/recheck-own-question", () => ({
  recheckOwnQuestionAction: mocks.recheckOwnQuestionAction,
}));

vi.mock("../actions/confirm-own-key", () => ({
  confirmOwnKeyAction: mocks.confirmOwnKeyAction,
}));

import type { OwnCheck as Check } from "../service/own-check";
import { OwnCheck } from "./OwnCheck";

const job = (status: string) => ({ data: { kind: "ok", job: { status } } });
const box = (check: Check) => (
  <OwnCheck questionId="q" versionId="v" rowVersion={3} check={check} />
);
const render = (check: Check) => renderWithIntl(box(check));
const keep = () => screen.queryByRole("button", { name: "Kunci saya benar" });
const again = () => screen.queryByRole("button", { name: "Periksa lagi" });
const AI_NOTE = "Pemeriksaan ini dilakukan AI dan bisa keliru.";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useJobStatus.mockReturnValue({ data: undefined });
  mocks.recheckOwnQuestionAction.mockResolvedValue({ ok: true, queued: "queued" });
  mocks.confirmOwnKeyAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("OwnCheck", () => {
  it("shows nothing for a question the AI is not asked about", () => {
    const { container } = render({ state: "none" });
    expect(container.textContent).toBe("");
  });

  it("says it is being checked, and reads the page again when the job ends", () => {
    mocks.useJobStatus.mockReturnValue(job("running"));
    const { rerender } = render({ state: "checking", jobId: "j1" });
    expect(screen.getByRole("status").textContent).toContain("Sedang diperiksa");
    expect(mocks.useJobStatus).toHaveBeenCalledWith("j1");
    expect(screen.getByText(AI_NOTE)).toBeDefined();
    expect(mocks.refresh).not.toHaveBeenCalled();

    mocks.useJobStatus.mockReturnValue(job("succeeded"));
    rerender(box({ state: "checking", jobId: "j1" }));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it.each<[Check, string]>([
    [{ state: "agreed" }, "Jawaban AI sama dengan kunci Anda."],
    [{ state: "unclear" }, "AI tidak memberi jawaban yang jelas."],
  ])("states the result of %o, with nothing to repeat", (check, text) => {
    render(check);
    expect(screen.getByRole("status").textContent).toContain(text);
    expect(again()).toBeNull();
    expect(screen.getByText(AI_NOTE)).toBeDefined();
  });

  it("says what the app got when it disagrees", () => {
    render({ state: "disagreed", sentence: "Aplikasi mendapat 24, kunci Anda 26." });
    expect(screen.getByRole("status").textContent).toContain(
      "Aplikasi mendapat 24, kunci Anda 26.",
    );
    expect(again()).toBeNull();
  });

  it.each<[Check, string]>([
    [{ state: "failed" }, "Pemeriksaan belum berhasil."],
    [{ state: "cap" }, "Batas pemeriksaan hari ini sudah tercapai."],
    [{ state: "never" }, "Soal ini belum diperiksa."],
  ])("offers another try for %o", async (check, text) => {
    const user = userEvent.setup();
    render(check);
    expect(screen.getByRole("status").textContent).toContain(text);
    await user.click(screen.getByRole("button", { name: "Periksa lagi" }));
    expect(mocks.recheckOwnQuestionAction).toHaveBeenCalledWith({ questionId: "q" });
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalled();
    });
  });

  it("says so when the cap is still reached, or the request fails", async () => {
    const user = userEvent.setup();
    mocks.recheckOwnQuestionAction.mockResolvedValueOnce({ ok: true, queued: "cap" });
    render({ state: "failed" });
    await user.click(screen.getByRole("button", { name: "Periksa lagi" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "Batas pemeriksaan hari ini sudah tercapai.",
      );
    });
    mocks.recheckOwnQuestionAction.mockRejectedValueOnce(new Error("offline"));
    await user.click(screen.getByRole("button", { name: "Periksa lagi" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Belum berhasil. Coba lagi.",
    );
  });

  it("says why when the day's shared quota is gone", async () => {
    const user = userEvent.setup();
    mocks.recheckOwnQuestionAction.mockResolvedValue({ ok: true, queued: "budget" });
    render({ state: "failed" });
    await user.click(screen.getByRole("button", { name: "Periksa lagi" }));
    await waitFor(() => {
      expect(screen.getByRole("status").textContent).toContain(
        "Kuota pemeriksaan bersama sedang habis. Coba lagi beberapa menit lagi.",
      );
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(again()).not.toBeNull();
  });

  const DISAGREED: Check = { state: "disagreed", sentence: "Aplikasi mendapat 24." };
  const NOTE = "Sudah saya hitung ulang.";

  it("offers to keep the key or to edit the question when it disagrees", () => {
    render(DISAGREED);
    expect(keep()).not.toBeNull();
    expect(screen.getByRole("link", { name: "Ubah soal" }).getAttribute("href")).toBe(
      "/question-bank/q/edit",
    );
  });

  it("says a contradiction found without AI as that", () => {
    render({ state: "mismatch" });
    expect(screen.getByRole("status").textContent).toContain(
      "Pemeriksaan menemukan ketidaksesuaian.",
    );
    expect(keep()).not.toBeNull();
    expect(screen.queryByText(AI_NOTE)).toBeNull();
  });

  it("asks why, and keeps the key with the note", async () => {
    const user = userEvent.setup();
    render(DISAGREED);
    await user.click(screen.getByRole("button", { name: "Kunci saya benar" }));
    const dialog = await screen.findByRole("dialog", { name: "Kunci saya benar" });
    const note = within(dialog).getByRole("textbox", { name: "Catatan" });
    const submit = within(dialog).getByRole("button", { name: "Simpan catatan" });

    await user.type(note, "pendek");
    await user.click(submit);
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "Catatan harus 10 sampai 500 karakter.",
    );
    expect(mocks.confirmOwnKeyAction).not.toHaveBeenCalled();

    await user.clear(note);
    await user.type(note, NOTE);
    await user.click(submit);
    expect(mocks.confirmOwnKeyAction).toHaveBeenCalledWith({
      questionId: "q",
      versionId: "v",
      rowVersion: 3,
      note: NOTE,
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("asks before a typed note is thrown away", async () => {
    const user = userEvent.setup();
    render(DISAGREED);
    await user.click(screen.getByRole("button", { name: "Kunci saya benar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), NOTE);
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Kunci saya benar" }));
    const again = await screen.findByRole("dialog");
    expect(within(again).getByRole("textbox")).toHaveProperty("value", "");
    await user.type(within(again).getByRole("textbox"), NOTE);
    await user.keyboard("{Escape}");
    expect(within(again).getByRole("alert").textContent).toContain("belum disimpan");
  });

  it.each([
    ["conflict", "Soal ini sudah berubah. Muat ulang halaman."],
    ["generic", "Belum berhasil. Coba lagi."],
  ])("keeps the note and says so when it is refused: %s", async (reason, text) => {
    const user = userEvent.setup();
    mocks.confirmOwnKeyAction.mockResolvedValue({ ok: false, reason });
    render(DISAGREED);
    await user.click(screen.getByRole("button", { name: "Kunci saya benar" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), NOTE);
    await user.click(within(dialog).getByRole("button", { name: "Simpan catatan" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(text);
    expect(within(dialog).getByRole("textbox")).toHaveProperty("value", NOTE);
  });

  it("shows the key as confirmed, with the note and what was found", () => {
    render({
      state: "confirmed",
      note: NOTE,
      sentence: "Aplikasi mendapat 24.",
      ai: true,
    });
    const status = screen.getByRole("status").textContent;
    expect(status).toContain("Anda sudah memastikan kunci ini benar");
    expect(status).toContain("Aplikasi mendapat 24.");
    expect(screen.getByText(NOTE)).toBeDefined();
    expect(keep()).toBeNull();
    expect(screen.getByRole("link", { name: "Ubah soal" })).toBeDefined();
    expect(screen.getByText(AI_NOTE)).toBeDefined();
  });
});

describe("OwnCheck with a fault of the question itself", () => {
  it("says what is wrong", () => {
    render({ state: "mismatch", faults: ["Pilihan bernilai sama: A dan B."] });
    expect(screen.getByRole("status").textContent).toContain(
      "Pilihan bernilai sama: A dan B.",
    );
  });
});
