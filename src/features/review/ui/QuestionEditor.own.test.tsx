// @vitest-environment jsdom
// What the editor does differently for a question the teacher wrote.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({ push: vi.fn(), editQuestionAction: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
}));
vi.mock("../actions/edit-question", () => ({
  editQuestionAction: mocks.editQuestionAction,
}));

import type { EditInput } from "../schema/edit-input";
import { QuestionEditor } from "./QuestionEditor";

const initial: EditInput = {
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "",
  steps: [],
};

const renderEditor = () =>
  renderWithIntl(
    <QuestionEditor
      questionId="22222222-2222-4222-8222-222222222222"
      rowVersion={3}
      initial={initial}
      own
      approved
      banked
      returnTo="/question-bank/q"
    />,
  );

async function changeStemAndSave(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByRole("textbox", { name: "Teks soal" }), " Lagi.");
  await user.click(screen.getByRole("button", { name: "Simpan versi baru" }));
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
  mocks.editQuestionAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("QuestionEditor on an own question", () => {
  it("saves with an empty Pembahasan, and says the question stays in the bank", async () => {
    const user = userEvent.setup();
    renderEditor();
    expect(screen.getByRole("textbox", { name: "Pembahasan (opsional)" })).toBeDefined();
    expect(
      screen.getByText(/Soal ini tulisan Anda dan tetap di Bank Soal/),
    ).toBeDefined();
    await changeStemAndSave(user);
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/question-bank/q");
    });
    expect(mocks.editQuestionAction).toHaveBeenCalledWith(
      expect.objectContaining({ own: true }),
    );
  });

  it("has no final answer field: the marked option is the answer", () => {
    renderEditor();
    expect(screen.queryByRole("textbox", { name: "Jawaban akhir" })).toBeNull();
  });

  it("previews plain maths as the formula it will be saved as", async () => {
    const user = userEvent.setup();
    renderEditor();
    const previews = () => screen.queryAllByText("Pratinjau").length;
    expect(previews()).toBe(1);
    await user.type(screen.getByRole("textbox", { name: "Teks pilihan A" }), "/2");
    await waitFor(
      () => {
        expect(previews()).toBe(2);
      },
      { timeout: 2000 },
    );
  });

  it("shows the findings and saves them with a note", async () => {
    const user = userEvent.setup();
    mocks.editQuestionAction.mockResolvedValueOnce({
      ok: false,
      reason: "findings",
      findings: ["Pilihan bernilai sama: A dan B."],
    });
    renderEditor();
    await changeStemAndSave(user);
    expect(await screen.findByText("Pilihan bernilai sama: A dan B.")).toBeDefined();
    await user.type(
      screen.getByRole("textbox", { name: "Catatan" }),
      "Sengaja dibuat sama.",
    );
    await user.click(screen.getByRole("button", { name: "Simpan dengan catatan" }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });
    expect(mocks.editQuestionAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ note: "Sengaja dibuat sama." }),
    );
  });
});
