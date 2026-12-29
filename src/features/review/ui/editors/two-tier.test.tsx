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

const options = (texts: string[]) =>
  texts.map((textMd, i) => ({ label: (["A", "B", "C", "D"] as const)[i], textMd }));

const initial: EditInput = {
  type: "two_tier",
  stemMd: "Berapa sisi miringnya?",
  options: options(["14", "10", "12", "48"]),
  correctLabel: "B",
  reasonOptions: options(["Satu.", "Dua.", "Tiga.", "Empat."]),
  reasonLabel: "C",
  answerDisplayMd: "10 cm",
  explanationMd: "Pythagoras.",
  steps: ["Kuadratkan."],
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

describe("QuestionEditor, pilihan ganda beralasan", () => {
  it("edits the options and the reasons, each with its own key", () => {
    open();
    expect(screen.getByLabelText("Teks pilihan C")).toHaveProperty("value", "12");
    expect(screen.getByLabelText("Teks alasan C")).toHaveProperty("value", "Tiga.");
    expect(
      screen.getByRole("radio", { name: "Jadikan alasan C sebagai kunci" }),
    ).toHaveProperty("checked", true);
  });

  it("saves the changed reason key", async () => {
    open();
    fireEvent.click(
      screen.getByRole("radio", { name: "Jadikan alasan A sebagai kunci" }),
    );
    save();
    await waitFor(() => {
      expect(push).toHaveBeenCalledWith("/back");
    });
    expect(editQuestionAction.mock.calls[0][0]).toMatchObject({
      content: { type: "two_tier", correctLabel: "B", reasonLabel: "A" },
    });
  });

  it("refuses an empty reason", async () => {
    open();
    fireEvent.change(screen.getByLabelText("Teks alasan B"), { target: { value: "" } });
    save();
    expect(await screen.findByText("Isi alasan B.")).toBeTruthy();
    expect(editQuestionAction).not.toHaveBeenCalled();
  });
});
