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
  type: "complex_choice",
  variant: "multi_select",
  stemMd: "Pilih bilangan genap.",
  statements: [
    { textMd: "2", correct: true },
    { textMd: "3", correct: false },
    { textMd: "4", correct: true },
    { textMd: "5", correct: false },
  ],
  explanationMd: "Bagi dua.",
  steps: ["Periksa."],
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

describe("QuestionEditor, PG kompleks", () => {
  it("edits each option and its key, with no answer field", () => {
    open();
    expect(screen.getByLabelText("Teks pilihan C")).toHaveProperty("value", "4");
    const key = screen.getByRole("checkbox", { name: "Pilihan C termasuk kunci" });
    expect(key).toHaveProperty("checked", true);
    expect(screen.queryByLabelText("Jawaban akhir")).toBeNull();
  });

  it("saves the changed keys", async () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilihan B termasuk kunci" }));
    save();
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/back");
    });
    expect(editQuestionAction.mock.calls[0][0]).toMatchObject({
      content: {
        type: "complex_choice",
        variant: "multi_select",
        statements: [{}, { textMd: "3", correct: true }, {}, {}],
      },
    });
  });

  it("refuses a multi_select with one right option", async () => {
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Pilihan A termasuk kunci" }));
    save();
    expect(
      await screen.findByText("Pilih minimal 2 pilihan sebagai kunci."),
    ).toBeTruthy();
    expect(editQuestionAction).not.toHaveBeenCalled();
  });
});
