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

import { editFormSchemaFor, type EditInput } from "../schema/edit-input";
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

describe("QuestionEditor on a question typed in plain maths", () => {
  const stored: EditInput = {
    ...initial,
    stemMd: "Hitung $\\frac{3}{4} + x^2$.",
    options: initial.options.map((option) => ({
      ...option,
      textMd: `$${option.textMd}^2$`,
    })),
    answerDisplayMd: "$2^2$",
    explanationMd: "Karena $\\sqrt{16} = 4$.",
    steps: ["$2 \\times 3$"],
    level: null,
  };
  const box = (name: string) => screen.getByRole("textbox", { name });
  const value = (name: string) => (box(name) as HTMLTextAreaElement).value;
  const render = (own: boolean) =>
    renderWithIntl(
      <QuestionEditor
        questionId="22222222-2222-4222-8222-222222222222"
        rowVersion={3}
        initial={stored}
        own={own}
        approved
        banked
        returnTo="/question-bank/q"
      />,
    );

  it("shows the texts as they were typed", () => {
    render(true);
    expect(value("Teks soal")).toBe("Hitung 3/4 + x^2.");
    expect(value("Teks pilihan B")).toBe("2^2");
    expect(value("Pembahasan (opsional)")).toBe("Karena sqrt(16) = 4.");
    expect(value("Langkah 1")).toBe("2 * 3");
    expect(window.sessionStorage.length).toBe(0);
  });

  it("saves the same texts back, and keeps the draft as typed", async () => {
    const user = userEvent.setup();
    render(true);
    await user.type(box("Teks soal"), " Lagi.");
    await waitFor(() => {
      expect(window.sessionStorage.getItem(window.sessionStorage.key(0) ?? "")).toContain(
        "Hitung 3/4 + x^2. Lagi.",
      );
    });
    await user.click(screen.getByRole("button", { name: "Simpan versi baru" }));
    await waitFor(() => {
      expect(mocks.editQuestionAction).toHaveBeenCalled();
    });
    const [sent] = mocks.editQuestionAction.mock.calls[0] as [{ content: unknown }];
    expect(editFormSchemaFor(sent.content, true).parse(sent.content)).toEqual({
      ...stored,
      stemMd: "Hitung $\\frac{3}{4} + x^2$. Lagi.",
      answerDisplayMd: "$2^2$",
    });
  });

  it("leaves the texts of an AI question as stored", () => {
    render(false);
    expect(value("Teks soal")).toBe(stored.stemMd);
  });
});
