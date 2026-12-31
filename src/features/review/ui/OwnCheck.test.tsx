// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  useJobStatus: vi.fn(),
  recheckOwnQuestionAction: vi.fn(),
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

import type { OwnCheck as Check } from "../service/own-check";
import { OwnCheck } from "./OwnCheck";

const job = (status: string) => ({ data: { kind: "ok", job: { status } } });
const render = (check: Check) =>
  renderWithIntl(<OwnCheck questionId="q" check={check} />);
const again = () => screen.queryByRole("button", { name: "Periksa lagi" });
const AI_NOTE = "Pemeriksaan ini dilakukan AI dan bisa keliru.";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.useJobStatus.mockReturnValue({ data: undefined });
  mocks.recheckOwnQuestionAction.mockResolvedValue({ ok: true, queued: "queued" });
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
    rerender(<OwnCheck questionId="q" check={{ state: "checking", jobId: "j1" }} />);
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
});
