// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
const picture = vi.hoisted(() => ({
  remove: vi.fn(() => Promise.resolve({ ok: true })),
  add: vi.fn(() => Promise.resolve({ ok: true, jobId: "j1" })),
}));
vi.mock("@/features/review/actions/picture", () => ({
  addPictureAction: picture.add,
  removePictureAction: picture.remove,
}));
vi.mock("@/features/trash/actions/trash", () => ({ trashQuestionAction: vi.fn() }));
vi.mock("@/lib/jobs/client/use-job-status", () => ({
  useJobStatus: () => ({ data: undefined }),
}));
import type { BankQuestion } from "@/features/bank/service/bank";
import { BankDetail } from "./BankDetail";

afterEach(cleanup);

const bankQuestion: BankQuestion = {
  bankedAt: "2026-11-08T10:00:00.000Z",
  curriculum: {
    versionCode: "KM-2025",
    versionTitle: "Kurikulum",
    elementCode: "BIL",
    elementName: "Bilangan",
    topicTitle: "Bilangan Bulat",
    objectives: [{ code: "7.1", text: "Operasi bilangan bulat" }],
    sourceAnchor: null,
  },
  question: {
    type: "multiple_choice",
    questionId: "q1",
    versionId: "v1",
    versionNo: 1,
    rowVersion: 3,
    decision: "approved",
    override: false,
    banked: true,
    difficulty: "sedang",
    stemMd: "Hitung $2+2$.",
    options: [
      { label: "A", textMd: "3" },
      { label: "B", textMd: "4" },
      { label: "C", textMd: "5" },
      { label: "D", textMd: "6" },
    ],
    correctLabel: "B",
    answerDisplayMd: "4",
    explanationMd: "Jumlahkan.",
    steps: ["Tulis soalnya.", "Jumlahkan."],
    sources: [],
    verification: {
      status: "terverifikasi",
      checked: true,
      checks: [],
      crossCheck: "agree",
      regenerated: false,
      regenerationFailed: false,
    },
  },
};

describe("BankDetail", () => {
  it.each([
    ["short_answer", { type: "short_answer", hitungan: false, accepted: [] as string[] }],
    ["essay", { type: "essay", keyPoints: ["Membagi."] as string[] }],
  ] as const)("states the rule of a %s under its answer", (_name, body) => {
    const question = { ...bankQuestion.question, ...body, unit: "cm" };
    const view = renderWithIntl(
      <BankDetail
        bankQuestion={{
          ...bankQuestion,
          question: {
            ...question,
            answerRules: { exactness: { kind: "exact" }, unit: "required" },
          },
        }}
      />,
    );
    const line = screen.getByText("Jawaban harus tepat. Satuan wajib ditulis: cm.");
    expect(line.getAttribute("lang")).toBe("id");
    view.unmount();
    renderWithIntl(<BankDetail bankQuestion={{ ...bankQuestion, question }} />);
    expect(screen.queryByText(/Jawaban harus tepat/)).toBeNull();
  });

  it("has Buat ulang in the row of Ubah soal, and opens its form under the question", async () => {
    const user = userEvent.setup();
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    const edit = screen.getByRole("link", { name: "Ubah soal" });
    const again = screen.getByRole("button", { name: "Buat ulang" });
    expect(again.parentElement).toBe(edit.parentElement);
    await user.click(again);
    const form = screen.getByRole("form", { name: "Buat ulang soal ini" });
    expect(edit.parentElement?.contains(form)).toBe(false);
    expect(screen.getByRole("article").contains(form)).toBe(true);
  });

  it("removes a saved question's picture from its menu", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <BankDetail
        bankQuestion={{
          ...bankQuestion,
          question: {
            ...bankQuestion.question,
            illustration: {
              src: "/api/illustrations/v1",
              alt: "Kebun",
              width: 4,
              height: 3,
            },
          },
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    await user.click(await screen.findByRole("menuitem", { name: "Hapus gambar" }));
    await waitFor(() => {
      expect(picture.remove).toHaveBeenCalledWith({
        questionId: "q1",
        expectedRowVersion: 3,
      });
    });
    expect(await screen.findByText("Gambar dihapus.")).toBeDefined();
  });

  const withOptions = (atLimit?: true) => ({
    ...bankQuestion,
    question: {
      ...bankQuestion.question,
      pictureOptions: {
        canDraw: true,
        pendingJobId: null,
        ...(atLimit ? { atLimit } : {}),
      },
    },
  });

  it("adds a picture to a saved question that has none", async () => {
    const user = userEvent.setup();
    renderWithIntl(<BankDetail bankQuestion={withOptions()} />);
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    await user.click(await screen.findByRole("menuitem", { name: "Tambah gambar" }));
    expect(picture.add).toHaveBeenCalledWith({ questionId: "q1" });
    expect(await screen.findByText(/Sedang menggambar/)).toBeDefined();
  });

  it("offers no new picture once the daily limit is used up", async () => {
    const user = userEvent.setup();
    renderWithIntl(<BankDetail bankQuestion={withOptions(true)} />);
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    await screen.findByRole("menuitem", { name: "Detail pemeriksaan" });
    expect(screen.queryByRole("menuitem", { name: "Tambah gambar" })).toBeNull();
  });

  it("explains a picture that went with a changed story", () => {
    renderWithIntl(
      <BankDetail
        bankQuestion={{
          ...bankQuestion,
          question: { ...bankQuestion.question, pictureRemoved: true },
        }}
      />,
    );
    expect(
      screen.getByText(
        "Gambar dihapus karena cerita berubah. Tambahkan gambar baru jika perlu.",
      ),
    ).toBeDefined();
  });

  it("links to the version history of the question", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    expect(screen.getByRole("link", { name: "Riwayat versi" }).getAttribute("href")).toBe(
      "/question-bank/q1/history",
    );
  });

  it("shows the saved question read-only with no decision controls", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    expect(screen.getByRole("heading", { level: 1, name: "Detail soal" })).toBeTruthy();
    expect(screen.getByText("Kunci jawaban")).toBeTruthy();
    // A passed question shows no badge (design 2.2 and 2.4); its details sit in the menu.
    expect(screen.queryByText("Terverifikasi otomatis")).toBeNull();
    expect(screen.getByRole("button", { name: "Lainnya untuk soal 1" })).toBeTruthy();
    for (const name of ["Setujui", "Tolak", "Batalkan keputusan"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByText("Tersimpan di Bank Soal")).toBeNull();
  });

  it("shows the saved date, the curriculum panel and a back link", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    expect(screen.getByText("Disimpan 8 November 2026")).toBeTruthy();
    expect(screen.getByText("Bilangan Bulat")).toBeTruthy();
    const back = screen.getByRole("link", { name: "Kembali ke Bank Soal" });
    expect(back.getAttribute("href")).toBe("/question-bank");
    expect(back.className).toContain("min-h-11");
  });

  it("shows options, answer key, explanation, steps, source and verification details", () => {
    renderWithIntl(
      <BankDetail
        bankQuestion={{
          ...bankQuestion,
          curriculum: { ...bankQuestion.curriculum!, sourceAnchor: "Buku Siswa hlm. 12" },
        }}
      />,
    );
    const text = document.body.textContent;
    for (const expected of [
      "Kunci jawaban",
      "Pembahasan",
      "Jumlahkan.",
      "Tulis soalnya.",
      "Buku Siswa hlm. 12",
    ]) {
      expect(text).toContain(expected);
    }
    expect(screen.getByRole("list", { name: "Pilihan jawaban" })).toBeTruthy();
  });

  it("omits the curriculum panel without curriculum", () => {
    renderWithIntl(<BankDetail bankQuestion={{ ...bankQuestion, curriculum: null }} />);
    expect(screen.queryByText("Bilangan Bulat")).toBeNull();
  });

  it("titles the card with an h2 under the h1 and never as 'Soal 1'", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    expect(
      screen.getByRole("heading", { level: 2, name: "Soal tersimpan" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Soal 1" })).toBeNull();
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
  });

  it("offers to regenerate the saved question", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    const regenerate = screen.getByRole("button", { name: "Buat ulang" });
    expect(regenerate.getAttribute("aria-expanded")).toBe("false");
    expect(regenerate.className).toContain("min-h-11");
  });

  it("links to the edit page of the saved question", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    const edit = screen.getByRole("link", { name: "Ubah soal" });
    expect(edit.getAttribute("href")).toBe("/question-bank/q1/edit");
    expect(edit.className).toContain("min-h-11");
  });

  it("offers to move the question to the trash", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} />);
    const trash = screen.getByRole("button", {
      name: "Pindahkan ke Sampah: Bilangan Bulat",
    });
    expect(trash.className).toContain("min-h-11");
  });

  it("offers no Buat ulang on a question the teacher wrote", () => {
    renderWithIntl(
      <BankDetail
        bankQuestion={{
          ...bankQuestion,
          question: { ...bankQuestion.question, own: true },
        }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Buat ulang" })).toBeNull();
    expect(screen.getByRole("link", { name: "Ubah soal" })).toBeDefined();
  });

  it("says that a written question was saved", () => {
    renderWithIntl(<BankDetail bankQuestion={bankQuestion} saved />);
    const said = screen.getAllByRole("status").map((node) => node.textContent);
    expect(said).toContain("Soal tersimpan di Bank Soal.");
  });
});
