// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import type { EditInput } from "../../schema/edit-input";
import { QuestionEditor } from "../QuestionEditor";

const editQuestionAction = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("../../actions/edit-question", () => ({ editQuestionAction }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

beforeEach(() => {
  editQuestionAction.mockResolvedValue({ ok: true, versionId: "v", status: "x" });
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const initial: EditInput = {
  type: "essay",
  stemMd: "Hitung diagonalnya.",
  answerDisplayMd: "$d = 10$ cm",
  keyPoints: ["Menulis rumus.", "Menghitung akar."],
  explanationMd: "Pythagoras.",
  steps: ["Tulis rumus."],
};

const open = () =>
  renderWithIntl(
    <QuestionEditor
      questionId="q1"
      rowVersion={1}
      initial={initial}
      approved={false}
      banked={false}
      returnTo="/back"
    />,
  );
const save = () => fireEvent.click(screen.getByRole("button", { name: /Simpan/ }));
const points = () => screen.getByRole("textbox", { name: "Poin penilaian" });

describe("QuestionEditor, uraian", () => {
  it("edits the model answer and one key point per line, with no options", () => {
    open();
    expect(screen.getByRole("textbox", { name: "Jawaban model" })).toHaveProperty(
      "value",
      "$d = 10$ cm",
    );
    expect(points()).toHaveProperty("value", "Menulis rumus.\nMenghitung akar.");
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByLabelText("Jawaban akhir")).toBeNull();
  });

  it("saves the changed key points", async () => {
    open();
    fireEvent.change(points(), { target: { value: "Satu.\n\nDua.\nTiga." } });
    save();
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/back");
    });
    expect(editQuestionAction.mock.calls[0][0]).toMatchObject({
      content: { type: "essay", keyPoints: "Satu.\n\nDua.\nTiga." },
    });
  });

  it("says when a key point holds math that does not parse", async () => {
    editQuestionAction.mockResolvedValue({
      ok: false,
      reason: "invalid_math",
      fields: ["keyPoints"],
    });
    open();
    fireEvent.change(points(), { target: { value: "$\\frac{$\nDua." } });
    save();
    await screen.findByRole("alert");
    // The field itself says what is wrong.
    expect(points().getAttribute("aria-invalid")).toBe("true");
    const described = points().getAttribute("aria-describedby") ?? "";
    const messages = described
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "");
    expect(messages.join(" ")).toContain("Rumus di kolom ini tidak valid.");
    expect(
      screen.queryByText(
        "Tulis 2 sampai 5 poin, satu per baris, paling banyak 300 karakter per poin.",
      ),
    ).toBeNull();
  });

  it("refuses a single key point", async () => {
    open();
    fireEvent.change(points(), { target: { value: "Satu saja." } });
    save();
    expect(
      await screen.findByText(
        "Tulis 2 sampai 5 poin, satu per baris, paling banyak 300 karakter per poin.",
      ),
    ).toBeTruthy();
    expect(editQuestionAction).not.toHaveBeenCalled();
  });
});
