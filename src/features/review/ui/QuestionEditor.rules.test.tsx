// @vitest-environment jsdom
// The answer rule and the unit of a saved question.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { AnswerRules } from "@/lib/answer-rules";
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

const QUESTION_ID = "22222222-2222-4222-8222-222222222222";
const DRAFT_KEY = `question-edit-draft:${QUESTION_ID}`;
const ROUND: AnswerRules = {
  exactness: { kind: "round", places: 1 },
  unit: "optional",
};

const short = (answerRules: AnswerRules | null = ROUND): EditInput => ({
  type: "short_answer",
  stemMd: "Berapa panjangnya?",
  answerDisplayMd: "7,3",
  unit: "cm",
  accepted: [],
  explanationMd: "Bagi.",
  steps: [],
  answerRules,
});
const essay = (answerRules: AnswerRules | null = null, unit = "m"): EditInput => ({
  type: "essay",
  stemMd: "Jelaskan.",
  answerDisplayMd: "Karena 2.",
  keyPoints: ["Alasan", "Hasil"],
  explanationMd: "Bahas.",
  steps: [],
  unit,
  answerRules,
});

type User = ReturnType<typeof userEvent.setup>;

const renderEditor = (initial: EditInput, stimulusMd?: string) =>
  renderWithIntl(
    <QuestionEditor
      questionId={QUESTION_ID}
      rowVersion={3}
      initial={initial}
      stimulusMd={stimulusMd}
      approved={false}
      banked={false}
      returnTo="/generate/abc"
    />,
  );
const field = (name: string) => screen.getByRole("textbox", { name });
const fold = () => screen.getByRole("button", { name: /^Aturan jawaban/ });
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const saveButton = () =>
  screen.getByRole<HTMLButtonElement>("button", { name: "Simpan versi baru" });
const content = (call = 0) =>
  (
    mocks.editQuestionAction.mock.calls[call][0] as {
      content: Record<string, unknown>;
    }
  ).content;
const parsed = (call = 0) =>
  editFormSchemaFor(content(call)).parse(content(call)) as {
    unit?: string;
    answerRules?: AnswerRules | null;
  };

async function save(user: User) {
  const before = mocks.editQuestionAction.mock.calls.length;
  await user.click(saveButton());
  await waitFor(() => {
    expect(mocks.editQuestionAction).toHaveBeenCalledTimes(before + 1);
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.clearAllMocks();
  mocks.editQuestionAction.mockResolvedValue({ ok: true });
});
afterEach(cleanup);

describe("QuestionEditor, answer rule", () => {
  it("has no fold for another type", () => {
    renderEditor({
      type: "matching",
      stemMd: "Pasangkan.",
      premises: [{ textMd: "a", response: "A" }],
      responses: [{ textMd: "1" }],
      explanationMd: "Bahas.",
      steps: [],
    });
    expect(screen.queryByRole("button", { name: /^Aturan jawaban/ })).toBeNull();
  });

  it("starts from the stored rule, and opening changes nothing", async () => {
    const user = userEvent.setup();
    renderEditor(short());
    expect(
      within(fold()).getByText(
        "Dibulatkan sampai 1 desimal. Satuan tidak wajib ditulis.",
      ),
    ).toBeDefined();
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    fold().focus();
    await user.keyboard("{Enter}");
    expect(radio("Dibulatkan").checked).toBe(true);
    expect(radio("1 desimal").checked).toBe(true);
    expect(radio("Boleh tidak ditulis").checked).toBe(true);
    expect(screen.queryByText(/Ini aturan awal Anda/)).toBeNull();
    expect(saveButton().disabled).toBe(true);
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it.each([
    ["nothing else does", undefined, true],
    ["the text of its set does", "Bulatkan semua jawaban sampai satu desimal.", false],
  ])("shows the paper's rounding line when %s", async (_name, stimulusMd, shown) => {
    const user = userEvent.setup();
    renderEditor(short(), stimulusMd);
    await user.click(fold());
    expect(screen.queryByText("Bulatkan sampai 1 desimal.") !== null).toBe(shown);
  });

  it("says Belum diatur for a question without a rule, with Tanpa aturan inside", async () => {
    const user = userEvent.setup();
    renderEditor(short(null));
    expect(within(fold()).getByText("Belum diatur")).toBeDefined();
    await user.click(fold());
    expect(radio("Tanpa aturan").checked).toBe(true);
  });

  it("sends no rule when only something else changes", async () => {
    const user = userEvent.setup();
    renderEditor(short());
    await user.click(fold());
    await user.type(field("Teks soal"), " Lagi.");
    await save(user);
    expect(content()).not.toHaveProperty("answerRules");
    expect(parsed().answerRules).toBeUndefined();
  });

  it("saves a change of the rule alone", async () => {
    const user = userEvent.setup();
    renderEditor(short(null));
    await user.click(fold());
    await user.click(radio("Dibulatkan"));
    await user.click(radio("1 desimal"));
    await save(user);
    expect(parsed().answerRules).toEqual({
      exactness: { kind: "round", places: 1 },
      unit: "required",
    });
  });

  it("sends null when the rule is taken away", async () => {
    const user = userEvent.setup();
    renderEditor(short());
    await user.click(fold());
    await user.click(radio("Tanpa aturan"));
    expect(within(fold()).getByText("Tanpa aturan")).toBeDefined();
    await save(user);
    expect(parsed().answerRules).toBeNull();
  });

  it("shows and saves the unit of an uraian", async () => {
    const user = userEvent.setup();
    renderEditor(essay());
    expect(field("Satuan")).toHaveProperty("value", "m");
    await user.clear(field("Satuan"));
    await save(user);
    expect(content().unit).toBe("");
    expect(content()).not.toHaveProperty("answerRules");
  });

  it("opens the closed fold for a wrong amount and focuses it", async () => {
    const user = userEvent.setup();
    renderEditor(essay());
    await user.click(fold());
    await user.click(radio("Boleh selisih"));
    await user.click(fold());
    await user.click(saveButton());
    await waitFor(() => {
      expect(document.activeElement).toBe(field("Selisih paling besar"));
    });
    expect(fold().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Tulis angka lebih dari 0, misalnya 0,5.")).toBeDefined();
    expect(mocks.editQuestionAction).not.toHaveBeenCalled();
  });

  it("restores the fold's choice and the unit from a draft", async () => {
    const user = userEvent.setup();
    const first = renderEditor(essay());
    await user.clear(field("Satuan"));
    await user.type(field("Satuan"), "km");
    await user.click(fold());
    await user.click(radio("Boleh selisih"));
    await user.type(field("Selisih paling besar"), "0,5");
    first.unmount();

    renderEditor(essay());
    expect(screen.getByText("Draf yang belum tersimpan dipulihkan.")).toBeDefined();
    expect(field("Satuan")).toHaveProperty("value", "km");
    await save(user);
    expect(parsed()).toMatchObject({
      unit: "km",
      answerRules: { exactness: { kind: "tolerance", amount: "0.5" } },
    });
  });

  it.each([
    ["from before the rule", undefined],
    ["with an unreadable rule", { kind: "sometimes" }],
  ])("restores a draft %s and keeps the saved unit", async (_name, answerRules) => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        type: "essay",
        keyPoints: "Alasan\nHasil",
        stemMd: "Draf lama",
        options: [],
        correctLabel: "A",
        answerDisplayMd: "Karena 2.",
        explanationMd: "Bahas.",
        steps: [],
        level: "",
        answerRules,
        baseRowVersion: 3,
      }),
    );
    renderEditor(essay(ROUND));
    await waitFor(() => {
      expect(field("Teks soal")).toHaveProperty("value", "Draf lama");
    });
    expect(field("Satuan")).toHaveProperty("value", "m");
    await save(user);
    expect(content().unit).toBe("m");
    expect(parsed().answerRules).toBeUndefined();
  });

  it("has no axe violations with the fold open (colour contrast excluded)", async () => {
    const user = userEvent.setup();
    const { container } = renderEditor(short());
    await user.click(fold());
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
