// @vitest-environment jsdom
// The answer rule and the unit of a question the teacher is writing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import type { AnswerRules } from "@/lib/answer-rules";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createOwnQuestionAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("../actions/create-own-question", () => ({
  createOwnQuestionAction: mocks.createOwnQuestionAction,
}));

import { chooseOption } from "@/test/select";
import { editFormSchemaFor } from "../schema/edit-input";
import { NewQuestionForm } from "./NewQuestionForm";

const TOPICS = [
  { id: "t-8a", grade: 8 as const, title: "Persamaan linear", element: "Aljabar" },
];
const DRAFT_KEY = "question-new-draft";
const DEFAULTS: AnswerRules = { exactness: { kind: "exact" }, unit: "required" };
const FROM_DEFAULT =
  "Ini aturan awal Anda. Kalau tidak diubah, aplikasi menyesuaikannya dengan jawaban yang Anda tulis.";
const UNKNOWN_DEFAULT =
  "Aturan awal Anda tidak bisa dimuat sekarang. Kalau tidak dipilih di sini, aplikasi memakainya saat soal disimpan.";

type User = ReturnType<typeof userEvent.setup>;

const renderForm = (defaults: AnswerRules | null = DEFAULTS) =>
  renderWithIntl(<NewQuestionForm topics={TOPICS} answerDefaults={defaults} />);
const field = (name: string) => screen.getByRole("textbox", { name });
const fold = () => screen.getByRole("button", { name: /^Aturan jawaban/ });
const queryFold = () => screen.queryByRole("button", { name: /^Aturan jawaban/ });
const radio = (name: string) => screen.getByRole<HTMLInputElement>("radio", { name });
const content = (call = 0) =>
  (
    mocks.createOwnQuestionAction.mock.calls[call][0] as {
      content: Record<string, unknown>;
    }
  ).content;
const parsed = (call = 0) =>
  editFormSchemaFor(content(call), true).parse(content(call)) as {
    unit?: string;
    answerRules?: AnswerRules | null;
  };

async function start(user: User, type: "Isian singkat" | "Uraian") {
  await chooseOption(
    screen.getByRole("combobox", { name: "Topik" }),
    "Persamaan linear",
    user,
  );
  await user.click(radio(type));
  await user.type(field("Teks soal"), "Berapa 22 dibagi 3?");
  if (type === "Isian singkat") {
    await user.type(field("Jawaban akhir"), "7,3");
  } else {
    await user.type(field("Jawaban model"), "Hasilnya 7,3.");
    await user.type(field("Poin penilaian"), "Membagi dengan benar{Enter}Menulis hasil");
  }
}

async function save(user: User, button = "Simpan") {
  const before = mocks.createOwnQuestionAction.mock.calls.length;
  await user.click(screen.getByRole("button", { name: button }));
  await waitFor(() => {
    expect(mocks.createOwnQuestionAction).toHaveBeenCalledTimes(before + 1);
  });
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.clearAllMocks();
  mocks.createOwnQuestionAction.mockResolvedValue({ ok: true, questionId: "new-id" });
});
afterEach(cleanup);

describe("NewQuestionForm, answer rule", () => {
  it("has a fold only for an isian singkat and an uraian", async () => {
    const user = userEvent.setup();
    renderForm();
    expect(queryFold()).toBeNull();
    await user.click(radio("Isian singkat"));
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    await user.click(radio("Uraian"));
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    await user.click(radio("PG kompleks"));
    expect(queryFold()).toBeNull();
  });

  it.each([
    ["Isian singkat", "Jawaban akhir", "Pembahasan (opsional)"],
    ["Uraian", "Jawaban model", "Poin penilaian"],
  ])("puts the fold of %s after the unit", async (type, answer, next) => {
    const user = userEvent.setup();
    renderForm();
    await user.click(radio(type));
    const order = [field(answer), field("Satuan"), fold(), field(next)];
    for (let i = 1; i < order.length; i++) {
      expect(
        order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).not.toBe(0);
    }
  });

  it("shows the default while untouched, and opening by keyboard or mouse changes nothing", async () => {
    const user = userEvent.setup();
    renderForm({ exactness: { kind: "round", places: 1 }, unit: "required" });
    await user.click(radio("Isian singkat"));
    const summary = within(fold()).getByText("Dibulatkan sampai 1 desimal.");
    expect(summary.getAttribute("lang")).toBe("id");
    // Said, because the rule that is saved is fitted to the answer.
    expect(fold().textContent).toContain("Aturan awal: Dibulatkan sampai 1 desimal.");
    expect(screen.queryByText(FROM_DEFAULT)).toBeNull();

    fold().focus();
    await user.keyboard("{Enter}");
    expect(fold().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(FROM_DEFAULT)).toBeDefined();
    expect(radio("Dibulatkan").checked).toBe(true);
    expect(radio("1 desimal").checked).toBe(true);
    await user.click(fold());
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("radio", { name: "Dibulatkan" })).toBeNull();
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("sends no rule while the fold is untouched", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.click(fold());
    await save(user);
    expect(content()).not.toHaveProperty("answerRules");
    expect(parsed().answerRules).toBeUndefined();
  });

  it("adds the unit to the summary and offers the unit choice once Satuan is filled", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(radio("Isian singkat"));
    await user.click(fold());
    expect(screen.queryByRole("group", { name: "Satuan jawaban" })).toBeNull();
    await user.type(field("Satuan"), "cm");
    expect(
      within(fold()).getByText("Jawaban harus tepat. Satuan wajib ditulis: cm."),
    ).toBeDefined();
    await user.click(radio("Boleh tidak ditulis"));
    expect(
      within(fold()).getByText("Jawaban harus tepat. Satuan tidak wajib ditulis."),
    ).toBeDefined();
    expect(screen.queryByText(FROM_DEFAULT)).toBeNull();
  });

  it("sends the chosen rule, picked with the keyboard", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    fold().focus();
    await user.keyboard(" ");
    radio("Dibulatkan").focus();
    await user.keyboard(" ");
    radio("1 desimal").focus();
    await user.keyboard(" ");
    await save(user);
    expect(content().answerRules).toEqual({
      kind: "round",
      places: 1,
      amount: "",
      unit: "required",
    });
    expect(parsed().answerRules).toEqual({
      exactness: { kind: "round", places: 1 },
      unit: "required",
    });
  });

  it("no longer calls it the default once something is chosen, and says what is missing", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(radio("Isian singkat"));
    await user.click(fold());
    await user.click(radio("Dibulatkan"));
    expect(fold().textContent).not.toContain("Aturan awal");
    await user.click(radio("Boleh selisih"));
    expect(within(fold()).getByText("Selisihnya belum diisi")).toBeDefined();
  });

  it("sends null for Tanpa aturan", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.click(fold());
    await user.click(radio("Tanpa aturan"));
    expect(within(fold()).getByText("Tanpa aturan")).toBeDefined();
    await save(user);
    expect(parsed().answerRules).toBeNull();
  });

  it("works without a default, with nothing chosen until the teacher does", async () => {
    const user = userEvent.setup();
    renderForm(null);
    await start(user, "Isian singkat");
    expect(within(fold()).getByText("Belum diatur")).toBeDefined();
    await user.click(fold());
    expect(screen.getByText(UNKNOWN_DEFAULT)).toBeDefined();
    for (const name of ["Nilai tepat", "Dibulatkan", "Boleh selisih", "Tanpa aturan"]) {
      expect(radio(name).checked, name).toBe(false);
    }
    await save(user);
    expect(content()).not.toHaveProperty("answerRules");
  });

  it("can choose Tanpa aturan when the default could not be loaded", async () => {
    const user = userEvent.setup();
    renderForm(null);
    await start(user, "Isian singkat");
    await user.click(fold());
    await user.click(radio("Tanpa aturan"));
    expect(screen.queryByText(UNKNOWN_DEFAULT)).toBeNull();
    await save(user);
    expect(parsed().answerRules).toBeNull();
  });

  it("gives an uraian a unit of its own, with the same hint and limit", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Uraian");
    const unit = field("Satuan");
    expect(unit.getAttribute("maxlength")).toBe("40");
    expect(screen.getByText("Kosongkan bila jawabannya tanpa satuan.")).toBeDefined();
    await user.type(unit, "cm");
    await user.click(fold());
    await user.click(radio("Boleh selisih"));
    await user.type(field("Selisih paling besar"), "0,5");
    await save(user);
    expect(content().unit).toBe("cm");
    expect(parsed()).toMatchObject({
      unit: "cm",
      answerRules: {
        exactness: { kind: "tolerance", amount: "0.5" },
        unit: "required",
      },
    });
  });

  it("opens the closed fold for a wrong amount and focuses it, every time", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.click(fold());
    await user.click(radio("Boleh selisih"));
    for (const press of ["mouse", "keyboard"]) {
      await user.click(fold());
      expect(fold().getAttribute("aria-expanded")).toBe("false");
      const button = screen.getByRole("button", { name: "Simpan" });
      if (press === "mouse") await user.click(button);
      else {
        button.focus();
        await user.keyboard("{Enter}");
      }
      await waitFor(() => {
        expect(document.activeElement).toBe(field("Selisih paling besar"));
      });
      expect(fold().getAttribute("aria-expanded")).toBe("true");
      expect(field("Selisih paling besar").getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByText("Tulis angka lebih dari 0, misalnya 0,5.")).toBeDefined();
    }
    expect(mocks.createOwnQuestionAction).not.toHaveBeenCalled();
    await user.type(field("Selisih paling besar"), "0,5");
    await waitFor(() => {
      expect(screen.queryByText("Tulis angka lebih dari 0, misalnya 0,5.")).toBeNull();
    });
  });

  it("starts the next question untouched", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.click(fold());
    await user.click(radio("Dibulatkan"));
    await save(user, "Simpan dan tulis lagi");
    await screen.findByRole("link", { name: "Lihat soal" });
    expect(within(fold()).getByText("Jawaban harus tepat.")).toBeDefined();
    expect(fold().getAttribute("aria-expanded")).toBe("false");
    await user.type(field("Teks soal"), "Lagi?");
    await user.type(field("Jawaban akhir"), "2");
    await save(user);
    expect(content(1)).not.toHaveProperty("answerRules");
  });

  it("keeps the unit and the choice between isian singkat and uraian only", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.type(field("Satuan"), "cm");
    await user.click(fold());
    await user.click(radio("Dibulatkan"));

    await user.click(radio("Uraian"));
    expect(field("Satuan")).toHaveProperty("value", "cm");
    expect(
      within(fold()).getByText("Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm."),
    ).toBeDefined();
    await user.type(field("Jawaban model"), "Hasilnya 7,33.");
    await user.type(field("Poin penilaian"), "Membagi dengan benar{Enter}Menulis hasil");
    await save(user, "Simpan");
    expect(content()).toMatchObject({
      type: "essay",
      unit: "cm",
      answerRules: { kind: "round", places: 2 },
    });
  });

  it("drops both for another type", async () => {
    const user = userEvent.setup();
    renderForm();
    await start(user, "Isian singkat");
    await user.type(field("Satuan"), "cm");
    await user.click(fold());
    await user.click(radio("Dibulatkan"));

    await user.click(radio("Pilihan ganda"));
    for (const [label, text] of [
      ["A", "1"],
      ["B", "2"],
      ["C", "3"],
      ["D", "4"],
    ]) {
      await user.type(field(`Teks pilihan ${label}`), text);
    }
    await user.click(radio("Jadikan pilihan B kunci jawaban"));
    await save(user);
    expect(content()).not.toHaveProperty("answerRules");
    expect(content()).not.toHaveProperty("unit");
    await user.click(radio("Isian singkat"));
    expect(field("Satuan")).toHaveProperty("value", "");
    expect(within(fold()).getByText("Jawaban harus tepat.")).toBeDefined();
  });

  it("keeps the fold's choice and the unit in the unsaved draft", async () => {
    const user = userEvent.setup();
    const first = renderForm();
    await start(user, "Uraian");
    await user.type(field("Satuan"), "cm");
    await user.click(fold());
    await user.click(radio("Dibulatkan"));
    await user.click(radio("3 desimal"));
    first.unmount();

    renderForm();
    expect(field("Satuan")).toHaveProperty("value", "cm");
    await user.click(fold());
    expect(radio("3 desimal").checked).toBe(true);
    await save(user);
    expect(parsed().answerRules).toEqual({
      exactness: { kind: "round", places: 3 },
      unit: "required",
    });
  });

  it.each([
    ["from before the rule", undefined],
    ["with an unreadable rule", { kind: "sometimes" }],
  ])("restores the rest of a draft %s", (_name, answerRules) => {
    window.sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        questionId: "22222222-2222-4222-8222-222222222222",
        about: { grade: 8, topicId: "t-8a", difficulty: "sulit" },
        content: {
          type: "essay",
          keyPoints: "Satu\nDua",
          stemMd: "Draf lama",
          options: [],
          correctLabel: "A",
          answerDisplayMd: "Jawaban lama",
          explanationMd: "",
          steps: [],
          level: "",
          answerRules,
        },
      }),
    );
    renderForm();
    expect(field("Teks soal")).toHaveProperty("value", "Draf lama");
    expect(field("Jawaban model")).toHaveProperty("value", "Jawaban lama");
    expect(field("Poin penilaian")).toHaveProperty("value", "Satu\nDua");
    expect(field("Satuan")).toHaveProperty("value", "");
    expect(within(fold()).getByText("Jawaban harus tepat.")).toBeDefined();
  });

  it("still shows a finding about the rule and saves it with a note", async () => {
    const user = userEvent.setup();
    const finding = "Jawaban akhir tidak sama dengan hasil yang dibulatkan.";
    mocks.createOwnQuestionAction.mockResolvedValueOnce({
      ok: false,
      reason: "findings",
      findings: [finding],
    });
    renderForm();
    await start(user, "Isian singkat");
    await user.click(fold());
    await user.click(radio("Dibulatkan"));
    await save(user);
    expect(within(await screen.findByRole("alert")).getByText(finding)).toBeDefined();
    await user.type(field("Catatan"), "Sudah saya cek.");
    await save(user, "Simpan dengan catatan");
    expect(content(1).answerRules).toEqual(content(0).answerRules);
    expect(mocks.createOwnQuestionAction.mock.calls[1][0]).toMatchObject({
      note: "Sudah saya cek.",
    });
  });

  it("has no axe violations with the fold open (colour contrast excluded)", async () => {
    const user = userEvent.setup();
    const { container } = renderForm();
    await user.click(radio("Uraian"));
    await user.type(field("Satuan"), "cm");
    await user.click(fold());
    await user.click(radio("Boleh selisih"));
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
