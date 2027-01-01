// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  createOwnQuestionAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("../actions/create-own-question", () => ({
  createOwnQuestionAction: mocks.createOwnQuestionAction,
}));

import { chooseOption, optionsOf } from "@/test/select";
import { NewQuestionForm } from "./NewQuestionForm";

const TOPICS = [
  { id: "t-8a", grade: 8 as const, title: "Persamaan linear", element: "Aljabar" },
  { id: "t-8b", grade: 8 as const, title: "Teorema Pythagoras", element: "Geometri" },
  { id: "t-9a", grade: 9 as const, title: "Fungsi kuadrat", element: "Aljabar" },
];
const DRAFT_KEY = "question-new-draft";

const renderForm = () =>
  renderWithIntl(<NewQuestionForm topics={TOPICS} answerDefaults={null} />);
const field = (name: string) => screen.getByRole("textbox", { name });
const sent = (call = 0) =>
  mocks.createOwnQuestionAction.mock.calls[call][0] as {
    questionId: string;
    grade: number;
    topicId: string;
    difficulty: string;
    content: Record<string, unknown>;
    note?: string;
  };

async function pickTopic(user: ReturnType<typeof userEvent.setup>) {
  await chooseOption(
    screen.getByRole("combobox", { name: "Topik" }),
    "Persamaan linear",
    user,
  );
}

async function fillMultipleChoice(user: ReturnType<typeof userEvent.setup>) {
  await user.type(field("Teks soal"), "Berapa 1 + 1?");
  for (const [label, text] of [
    ["A", "1"],
    ["B", "2"],
    ["C", "3"],
    ["D", "4"],
  ]) {
    await user.type(field(`Teks pilihan ${label}`), text);
  }
  await user.click(
    screen.getByRole("radio", { name: "Jadikan pilihan B kunci jawaban" }),
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  vi.clearAllMocks();
  mocks.createOwnQuestionAction.mockResolvedValue({ ok: true, questionId: "new-id" });
});
afterEach(cleanup);

describe("NewQuestionForm", () => {
  it("starts blank, with no key marked and the Pembahasan optional", () => {
    renderForm();
    expect(field("Teks soal")).toHaveProperty("value", "");
    expect(field("Pembahasan (opsional)")).toBeDefined();
    for (const radio of screen.getAllByRole("radio", { name: /kunci jawaban/ })) {
      expect(radio).toHaveProperty("checked", false);
    }
    expect(screen.queryByText("Pratinjau")).toBeNull();
  });

  it("asks for no final answer where the marked option is the answer", async () => {
    const user = userEvent.setup();
    renderForm();
    const answer = () => screen.queryByRole("textbox", { name: "Jawaban akhir" });
    expect(answer()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Pilihan ganda beralasan" }));
    expect(answer()).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Isian singkat" }));
    expect(answer()).not.toBeNull();
  });

  it("previews only a text that holds a formula", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(field("Teks soal"), "Berapa umur Ani?");
    await user.type(field("Teks pilihan A"), "12 tahun");
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(screen.queryByText("Pratinjau")).toBeNull();
    await user.type(field("Teks soal"), " Jika x^2 = 144.");
    expect(await screen.findByText("Pratinjau", {}, { timeout: 2000 })).toBeDefined();
    expect(screen.getAllByText("Pratinjau")).toHaveLength(1);
    expect(document.querySelector(".katex")).not.toBeNull();
  });

  it("keeps every text box at one height", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("radio", { name: "Uraian" }));
    await user.click(screen.getByRole("button", { name: "Tambah langkah" }));
    const boxes = [...document.querySelectorAll("textarea")];
    expect(boxes.length).toBeGreaterThan(3);
    for (const box of boxes) {
      expect(box.className).toContain("resize-none");
      expect(box.className).toMatch(/(^| )h-\d+( |$)/);
    }
  });

  it("explains how to type formulas at the content", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "Penjelasan: Isi soal" }));
    const help = await screen.findByRole("tooltip");
    for (const example of ["x^2", "3/4", "sqrt(16)"]) {
      expect(help.textContent).toContain(example);
    }
  });

  it("says a text is too long when it only is so as a formula", async () => {
    const user = userEvent.setup();
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    fireEvent.change(field("Teks pilihan A"), {
      target: { value: `${"a".repeat(296)} 3/4` },
    });
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText(/Maksimal 300 karakter/i)).toBeDefined();
  });

  it("offers only the topics of the chosen grade", async () => {
    const user = userEvent.setup();
    renderForm();
    const topic = () => screen.getByRole("combobox", { name: "Topik" });
    expect(await optionsOf(topic(), user)).toEqual([
      "Pilih topik",
      "Persamaan linear",
      "Teorema Pythagoras",
    ]);
    await chooseOption(screen.getByRole("combobox", { name: "Kelas" }), "Kelas 9", user);
    expect(await optionsOf(topic(), user)).toEqual(["Pilih topik", "Fungsi kuadrat"]);
  });

  it("asks for a topic and a key before sending anything", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByText("Pilih topik.")).toBeDefined();
    expect(screen.getByText("Tandai satu pilihan sebagai kunci jawaban.")).toBeDefined();
    expect(mocks.createOwnQuestionAction).not.toHaveBeenCalled();
  });

  it("saves and opens the question in the bank", async () => {
    const user = userEvent.setup();
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/question-bank/new-id?saved=1");
    });
    expect(sent()).toMatchObject({
      grade: 8,
      topicId: "t-8a",
      difficulty: "sedang",
      content: { stemMd: "Berapa 1 + 1?", correctLabel: "B", explanationMd: "" },
    });
    expect(sent().questionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(window.sessionStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("keeps the topic and type and clears the text for the next question", async () => {
    const user = userEvent.setup();
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan dan tulis lagi" }));
    const link = await screen.findByRole("link", { name: "Lihat soal" });
    expect(link.getAttribute("href")).toBe("/question-bank/new-id");
    expect(mocks.push).not.toHaveBeenCalled();
    expect(field("Teks soal")).toHaveProperty("value", "");
    expect(screen.getByRole("combobox", { name: "Topik" }).textContent).toContain(
      "Persamaan linear",
    );

    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => {
      expect(mocks.createOwnQuestionAction).toHaveBeenCalledTimes(2);
    });
    expect(sent(1).questionId).not.toBe(sent(0).questionId);
  });

  it("remembers the last grade and topic for the next visit", async () => {
    const user = userEvent.setup();
    const first = renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });
    first.unmount();
    renderForm();
    expect(screen.getByRole("combobox", { name: "Topik" }).textContent).toContain(
      "Persamaan linear",
    );
  });

  it("keeps the stem and the explanation when the type changes", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.type(field("Teks soal"), "Soal saya");
    await user.type(field("Pembahasan (opsional)"), "Karena.");
    await user.click(screen.getByRole("radio", { name: "Uraian" }));
    expect(field("Teks soal")).toHaveProperty("value", "Soal saya");
    expect(field("Pembahasan (opsional)")).toHaveProperty("value", "Karena.");
    expect(field("Jawaban model")).toBeDefined();
    expect(screen.queryByRole("textbox", { name: "Teks pilihan A" })).toBeNull();
  });

  it("adds and removes the statements of a PG kompleks", async () => {
    const user = userEvent.setup();
    renderForm();
    await pickTopic(user);
    await user.click(screen.getByRole("radio", { name: "PG kompleks" }));
    await user.type(field("Teks soal"), "Benar atau salah?");
    await user.click(screen.getByRole("button", { name: "Tambah pernyataan" }));
    for (const [i, text] of ["satu", "dua", "tiga", "empat"].entries()) {
      await user.type(field(`Pernyataan ${String(i + 1)}`), text);
    }
    await user.click(screen.getByRole("button", { name: "Hapus pernyataan 2" }));
    expect(field("Pernyataan 2")).toHaveProperty("value", "tiga");
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => {
      expect(mocks.createOwnQuestionAction).toHaveBeenCalled();
    });
    expect(sent().content).toMatchObject({
      type: "complex_choice",
      variant: "true_false",
      statements: [
        { textMd: "satu", correct: false },
        { textMd: "tiga", correct: false },
        { textMd: "empat", correct: false },
      ],
    });
  });

  it("adds a pair to a menjodohkan", async () => {
    const user = userEvent.setup();
    renderForm();
    await user.click(screen.getByRole("radio", { name: "Menjodohkan" }));
    expect(screen.getAllByRole("textbox", { name: /^Teks pilihan/ })).toHaveLength(4);
    await user.click(screen.getByRole("button", { name: "Tambah pernyataan" }));
    expect(screen.getAllByRole("textbox", { name: /^Pernyataan/ })).toHaveLength(4);
    expect(screen.getAllByRole("textbox", { name: /^Teks pilihan/ })).toHaveLength(5);
  });

  it("shows the findings and saves them only with a note", async () => {
    const user = userEvent.setup();
    mocks.createOwnQuestionAction.mockResolvedValueOnce({
      ok: false,
      reason: "findings",
      findings: ["Pilihan bernilai sama: A dan B."],
    });
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    const box = await screen.findByRole("alert");
    expect(within(box).getByText("Pilihan bernilai sama: A dan B.")).toBeDefined();

    await user.type(field("Catatan"), "Sengaja dibuat sama.");
    await user.click(screen.getByRole("button", { name: "Simpan dengan catatan" }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });
    expect(sent(1).note).toBe("Sengaja dibuat sama.");
    expect(sent(1).questionId).toBe(sent(0).questionId);
  });

  it("sends one request for a double click", async () => {
    const user = userEvent.setup();
    mocks.createOwnQuestionAction.mockReturnValue(new Promise(() => undefined));
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.dblClick(screen.getByRole("button", { name: "Simpan" }));
    expect(mocks.createOwnQuestionAction).toHaveBeenCalledTimes(1);
  });

  it("retries with the same id after a failure", async () => {
    const user = userEvent.setup();
    mocks.createOwnQuestionAction.mockRejectedValueOnce(new Error("offline"));
    renderForm();
    await pickTopic(user);
    await fillMultipleChoice(user);
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Soal belum tersimpan. Coba lagi.",
    );
    await user.click(screen.getByRole("button", { name: "Simpan" }));
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalled();
    });
    expect(sent(1).questionId).toBe(sent(0).questionId);
  });

  it("restores an unsaved draft and can discard it", async () => {
    const user = userEvent.setup();
    const first = renderForm();
    await pickTopic(user);
    await user.click(screen.getByRole("radio", { name: "Uraian" }));
    await user.type(field("Teks soal"), "Belum selesai");
    first.unmount();

    renderForm();
    expect(field("Teks soal")).toHaveProperty("value", "Belum selesai");
    expect(screen.getByRole("radio", { name: "Uraian" })).toHaveProperty("checked", true);
    await user.click(screen.getByRole("button", { name: "Buang draf" }));
    expect(field("Teks soal")).toHaveProperty("value", "");
  });

  it("asks before a link takes the teacher away from unsaved text", async () => {
    const user = userEvent.setup();
    renderForm();
    const outside = document.body.appendChild(document.createElement("a"));
    outside.href = "/home";
    outside.textContent = "Beranda";
    await user.type(field("Teks soal"), "Belum disimpan");
    await user.click(outside);
    const dialog = await screen.findByRole("dialog");
    expect(mocks.push).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Tinggalkan" }));
    expect(mocks.push).toHaveBeenCalledWith("/home");
    outside.remove();
  });
});
