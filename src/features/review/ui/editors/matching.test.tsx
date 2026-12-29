// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption, optionsOf } from "@/test/select";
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
  type: "matching",
  stemMd: "Jodohkan.",
  premises: [
    { textMd: "3 + 3", response: "B" },
    { textMd: "2 x 5", response: "C" },
    { textMd: "9 - 7", response: "A" },
  ],
  responses: [{ textMd: "2" }, { textMd: "6" }, { textMd: "10" }, { textMd: "12" }],
  explanationMd: "Hitung.",
  steps: ["Hitung."],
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
const picker = (number: number) =>
  screen.getByRole("combobox", { name: `Pasangan pernyataan ${String(number)}` });

describe("QuestionEditor, menjodohkan", () => {
  it("edits both lists and each pair, with no answer field", () => {
    open();
    expect(screen.getByLabelText("Pernyataan 2")).toHaveProperty("value", "2 x 5");
    expect(screen.getByLabelText("Teks pilihan D")).toHaveProperty("value", "12");
    expect(picker(1).textContent).toBe("B. 6");
    expect(screen.queryByLabelText("Jawaban akhir")).toBeNull();
  });

  it("shows each response's text in the picker", async () => {
    open();
    expect(await optionsOf(picker(1))).toEqual(["A. 2", "B. 6", "C. 10", "D. 12"]);
  });

  it("writes simple maths plainly in the picker", async () => {
    renderWithIntl(
      <QuestionEditor
        questionId="q2"
        rowVersion={1}
        initial={{
          ...initial,
          responses: [
            { textMd: "$\\frac{1}{2}$" },
            { textMd: "$2{,}5\\text{ cm}$" },
            { textMd: "$3 \\times 4$" },
            { textMd: "12" },
          ],
        }}
        approved={false}
        banked={false}
        returnTo="/back"
      />,
    );
    expect(await optionsOf(picker(1))).toEqual([
      "A. 1/2",
      "B. 2,5 cm",
      "C. 3 × 4",
      "D. 12",
    ]);
  });

  it("pairs with the keyboard and saves", async () => {
    const user = userEvent.setup();
    open();
    picker(1).focus();
    expect(document.activeElement).toBe(picker(1));
    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{ArrowDown}{ArrowDown}{Enter}");
    await waitFor(() => {
      expect(picker(1).textContent).toBe("D. 12");
    });
    await user.tab();
    save();
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/back");
    });
    expect(editQuestionAction.mock.calls[0][0]).toMatchObject({
      content: { type: "matching", premises: [{ response: "D" }, {}, {}] },
    });
  });

  it("refuses two premises with one response", async () => {
    open();
    await chooseOption(picker(1), "C. 10");
    save();
    expect(
      await screen.findByText("Setiap pernyataan harus punya pasangan yang berbeda."),
    ).toBeTruthy();
    expect(picker(1).getAttribute("aria-invalid")).toBe("true");
    const error = screen.getByText(
      "Setiap pernyataan harus punya pasangan yang berbeda.",
    );
    expect(picker(1).getAttribute("aria-describedby")).toBe(error.id);
    expect(editQuestionAction).not.toHaveBeenCalled();
  });
});
