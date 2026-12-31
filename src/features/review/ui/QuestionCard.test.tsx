// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { QuestionCard } from "./QuestionCard";

afterEach(cleanup);

const question = {
  type: "multiple_choice" as const,
  questionId: "q1",
  versionId: "v1",
  versionNo: 1,
  rowVersion: 1,
  decision: "draft" as const,
  override: false,
  banked: false,
  difficulty: "sedang" as const,
  stemMd: "Hitung $2+2$.",
  options: [
    { label: "A" as const, textMd: "3" },
    { label: "B" as const, textMd: "4" },
    { label: "C" as const, textMd: "5" },
    { label: "D" as const, textMd: "6" },
  ],
  correctLabel: "B" as const,
  answerDisplayMd: "4",
  explanationMd: "Jumlahkan.",
  steps: ["Tulis soalnya.", "Jumlahkan."],
  sources: [],
  verification: {
    status: "terverifikasi" as const,
    checked: true,
    checks: [],
    crossCheck: "agree" as const,
    regenerated: false,
    regenerationFailed: false,
  },
};

const wiring = () => ({ onDecide: vi.fn(), pending: false, error: null });

const openKey = () => {
  fireEvent.click(screen.getByRole("button", { name: "Kunci dan pembahasan" }));
};

describe("QuestionCard", () => {
  it("folds the key: no key mark, answer, explanation or steps until it is opened", () => {
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    expect(screen.getByRole("heading", { name: "Soal 1" })).toBeTruthy();
    expect(screen.getAllByRole("listitem").length).toBe(4);
    const fold = screen.getByRole("button", { name: "Kunci dan pembahasan" });
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Kunci jawaban")).toBeNull();
    expect(screen.queryByText("Jawaban akhir")).toBeNull();
    expect(screen.queryByText("Pembahasan")).toBeNull();
    expect(screen.queryByText("Tulis soalnya.")).toBeNull();
  });

  it("shows the key mark, the answer, the explanation and the steps once opened", () => {
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    openKey();
    expect(
      screen
        .getByRole("button", { name: "Kunci dan pembahasan" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(screen.getByText("Kunci jawaban").closest("li")?.textContent).toContain("B");
    expect(screen.getByText("Jawaban akhir").parentElement?.textContent).toContain("4");
    expect(screen.getByText("Pembahasan").parentElement?.textContent).toContain(
      "Jumlahkan.",
    );
    expect(screen.getByText("Tulis soalnya.")).toBeTruthy();
  });

  it("puts Setujui, Buat ulang and Tolak in one row, with the menu at its end", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={1}
        question={question}
        jobState="finished"
        regenerate={<button type="button">Buat ulang</button>}
        {...wiring()}
      />,
    );
    const rows = container.querySelectorAll("[data-slot='question-actions']");
    expect(rows.length).toBe(1);
    const names = Array.from(rows[0].querySelectorAll("button")).map(
      (button) => button.getAttribute("aria-label") ?? button.textContent,
    );
    expect(names).toEqual(["Setujui", "Buat ulang", "Tolak", "Lainnya untuk soal 1"]);
  });

  it("moves Ubah soal and Detail pemeriksaan into the menu", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <QuestionCard
        number={1}
        question={question}
        jobState="finished"
        editHref="/question-bank/q1/edit?next=%2Fgenerate%2Fr1"
        {...wiring()}
      />,
    );
    expect(screen.queryByRole("link", { name: "Ubah soal" })).toBeNull();
    expect(screen.queryByRole("button", { name: /detail pemeriksaan/i })).toBeNull();
    const trigger = screen.getByRole("button", { name: "Lainnya untuk soal 1" });
    expect(trigger.className).toMatch(/size-11/);
    await user.click(trigger);
    expect(
      (await screen.findByRole("menuitem", { name: "Ubah soal" })).getAttribute("href"),
    ).toBe("/question-bank/q1/edit?next=%2Fgenerate%2Fr1");
    await user.click(screen.getByRole("menuitem", { name: "Detail pemeriksaan" }));
    expect(screen.getByRole("dialog").textContent).toContain("Detail pemeriksaan soal 1");
  });

  it("offers no Ubah soal without an edit address", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    expect(
      await screen.findByRole("menuitem", { name: "Detail pemeriksaan" }),
    ).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Ubah soal" })).toBeNull();
  });

  it("shows the material page a question was written from, or that it was deleted", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        question={{
          ...question,
          sources: [
            { title: "Buku SPLDV", page: 3, href: "/materials/m1?page=3" },
            { title: null, page: 5, href: null },
          ],
        }}
        jobState="finished"
        readOnly
      />,
    );
    expect(
      screen
        .getByRole("link", { name: "Sumber: Buku SPLDV, hal. 3" })
        .getAttribute("href"),
    ).toBe("/materials/m1?page=3");
    expect(screen.getByText("Materi sumber telah dihapus")).toBeTruthy();
  });

  it("shows 'Sedang diperiksa' while the job is active and no run exists", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        jobState="running"
        {...wiring()}
        question={{
          ...question,
          verification: {
            ...question.verification,
            checked: false,
            status: "belum_dapat_diverifikasi",
            crossCheck: null,
          },
        }}
      />,
    );
    expect(screen.getAllByText("Sedang diperiksa").length).toBeGreaterThan(0);
    expect(screen.queryByText("Belum dapat diverifikasi")).toBeNull();
  });

  it("shows 'Menunggu pemeriksaan' while the job is deferred and no run exists", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        jobState="deferred"
        {...wiring()}
        question={{
          ...question,
          verification: { ...question.verification, checked: false, crossCheck: null },
        }}
      />,
    );
    expect(screen.getAllByText("Menunggu pemeriksaan").length).toBeGreaterThan(0);
  });

  it("renders the decision bar and passes decisions through", () => {
    const onDecide = vi.fn();
    renderWithIntl(
      <QuestionCard
        number={1}
        question={question}
        jobState="finished"
        onDecide={onDecide}
        pending={false}
        error="Keputusan belum tersimpan. Coba lagi."
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Tolak" }));
    expect(onDecide).toHaveBeenCalledWith("reject");
    expect(screen.getByRole("alert").textContent).toContain("belum tersimpan");
  });

  it.each([
    ["approved", "Disetujui"],
    ["rejected", "Ditolak"],
  ] as const)("collapses a %s card to one line with Batalkan", (decision, label) => {
    const onDecide = vi.fn();
    const { container } = renderWithIntl(
      <QuestionCard
        number={3}
        question={{ ...question, decision }}
        jobState="finished"
        regenerate={<button type="button">Buat ulang</button>}
        footer={<p>panel</p>}
        onDecide={onDecide}
      />,
    );
    const article = container.querySelector("article")!;
    expect(article.getAttribute("data-collapsed")).toBe("true");
    expect(article.className).toMatch(/flex-row/);
    expect(article.textContent).toContain("Soal 3");
    expect(article.textContent).toContain(label);
    // Nothing else: no stem, options, fold, regenerate or menu.
    expect(screen.queryByText("Hitung")).toBeNull();
    expect(screen.queryByRole("list", { name: "Pilihan jawaban" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Kunci dan pembahasan" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Buat ulang" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Lainnya untuk soal/ })).toBeNull();
    expect(screen.queryByText("panel")).toBeNull();
    const undo = screen.getByRole("button", { name: "Batalkan keputusan" });
    expect(undo.textContent).toBe("Batalkan");
    fireEvent.click(undo);
    expect(onDecide).toHaveBeenCalledWith("reset");
  });

  it("collapses a card saved to the bank without an undo", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={2}
        question={{ ...question, decision: "approved", banked: true }}
        jobState="finished"
        {...wiring()}
      />,
    );
    expect(container.querySelector("article")!.getAttribute("data-collapsed")).toBe(
      "true",
    );
    expect(container.textContent).toContain("Tersimpan di Bank Soal");
    expect(screen.queryByRole("button", { name: "Batalkan keputusan" })).toBeNull();
  });

  it("keeps a menu, the picture note and its status on a saved card", () => {
    renderWithIntl(
      <QuestionCard
        number={2}
        question={{
          ...question,
          decision: "approved",
          banked: true,
          pictureRemoved: true,
        }}
        jobState="finished"
        pictureStatus={<p>status gambar</p>}
        {...wiring()}
      />,
    );
    expect(screen.getByRole("button", { name: "Lainnya untuk soal 2" })).toBeTruthy();
    expect(screen.getByText(/Gambar dihapus karena cerita berubah/)).toBeTruthy();
    expect(screen.getByText("status gambar")).toBeTruthy();
  });

  it("shows the picture status where the picture goes, above the answer area", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={1}
        question={question}
        jobState="finished"
        pictureStatus={<p data-testid="picture-status">status gambar</p>}
        footer={<p data-testid="footer">kaki</p>}
        {...wiring()}
      />,
    );
    const status = screen.getByTestId("picture-status");
    const footer = screen.getByTestId("footer");
    const stem = container.querySelector("article")!.querySelector(".break-words")!;
    const follows = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    // After the stem and before the footer and the decision area, so the teacher sees it after
    // choosing "Tambah gambar" from the menu at the top.
    expect(follows(stem, status)).toBe(true);
    expect(follows(status, footer)).toBe(true);
    expect(screen.getAllByText("status gambar")).toHaveLength(1);
  });

  it("keeps a draft card open", () => {
    const { container } = renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    expect(container.querySelector("article")!.getAttribute("data-collapsed")).toBe(
      "false",
    );
  });

  it("mutes a rejected card and shows the Ditolak line", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={1}
        question={{ ...question, decision: "rejected" }}
        jobState="finished"
        {...wiring()}
      />,
    );
    expect(screen.getByText("Ditolak")).toBeTruthy();
    const className = container.querySelector("article")!.className;
    expect(className).toMatch(/bg-muted/);
    // Normal foreground text colour keeps the contrast.
    expect(className).not.toMatch(/text-muted-foreground/);
  });

  it("waits to approve a first-version contradiction while the job runs", () => {
    const contradiction = {
      ...question,
      verification: { ...question.verification, status: "ketidaksesuaian" as const },
    };
    const running = renderWithIntl(
      <QuestionCard
        number={1}
        question={contradiction}
        jobState="running"
        {...wiring()}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Menunggu pemeriksaan selesai" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Setujui dengan catatan" })).toBeNull();
    running.unmount();
    renderWithIntl(
      <QuestionCard
        number={1}
        question={contradiction}
        jobState="finished"
        {...wiring()}
      />,
    );
    expect(screen.getByRole("button", { name: "Setujui dengan catatan" })).toBeTruthy();
  });

  it("does not mute a draft card", () => {
    const { container } = renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    expect(container.querySelector("article")!.className).not.toMatch(/bg-muted/);
  });

  it("renders no decision controls in read-only mode and needs no decision props", () => {
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" readOnly />,
    );
    expect(screen.queryByRole("button", { name: "Setujui" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Tolak" })).toBeNull();
    expect(screen.queryByText("Tersimpan di Bank Soal")).toBeNull();
    // The bank detail opens with the key shown.
    expect(screen.getByText("Kunci jawaban")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Lainnya untuk soal 1" })).toBeTruthy();
  });

  it("uses a heading override as an h2 in read-only mode and keeps h3 'Soal n' otherwise", () => {
    const { unmount } = renderWithIntl(
      <QuestionCard
        number={1}
        question={question}
        jobState="finished"
        readOnly
        heading="Soal tersimpan"
      />,
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "Soal tersimpan" }),
    ).toBeTruthy();
    unmount();
    renderWithIntl(
      <QuestionCard number={2} question={question} jobState="finished" {...wiring()} />,
    );
    expect(screen.getByRole("heading", { level: 3, name: "Soal 2" })).toBeTruthy();
  });

  it("shows the number and the type in the header; the difficulty only in the bank detail", () => {
    const { container, unmount } = renderWithIntl(
      <QuestionCard number={2} question={question} jobState="finished" {...wiring()} />,
    );
    const header = container.querySelector("[data-slot='question-header']")!;
    expect(header.textContent).toContain("Soal 2");
    expect(header.textContent).toContain("Pilihan ganda");
    expect(header.textContent).not.toContain("Sedang");
    unmount();
    const bank = renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" readOnly />,
    );
    expect(
      bank.container.querySelector("[data-slot='question-header']")!.textContent,
    ).toContain("Pilihan ganda · Sedang");
  });

  it("shows the thinking level after the type, when there is one", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={1}
        question={{ ...question, level: "hots" }}
        jobState="finished"
        {...wiring()}
      />,
    );
    expect(
      container.querySelector("[data-slot='question-header']")?.textContent,
    ).toContain("HOTS");
  });

  it("marks the key option with an icon and 'Kunci jawaban'", () => {
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    openKey();
    const li = screen.getByText("Kunci jawaban").closest("li")!;
    expect(li.querySelector("svg")).not.toBeNull();
  });

  it("gives approved cards the success edge, rejected the destructive edge and undecided none", () => {
    const edge = (decision: "draft" | "approved" | "rejected") => {
      const view = renderWithIntl(
        <QuestionCard
          number={1}
          question={{ ...question, decision }}
          jobState="finished"
          {...wiring()}
        />,
      );
      const cls = view.container.querySelector("article")!.className;
      view.unmount();
      return cls;
    };
    expect(edge("approved")).toContain("border-l-success");
    expect(edge("rejected")).toContain("border-l-destructive");
    const draft = edge("draft");
    expect(draft).toContain("border-l-transparent");
    expect(draft).not.toContain("border-l-success");
    expect(draft).not.toContain("border-l-destructive");
  });

  it("typesets a unit exponent in an option and the final answer (B-005)", () => {
    const { container } = renderWithIntl(
      <QuestionCard
        number={1}
        question={{
          ...question,
          options: [
            { label: "A" as const, textMd: "30 cm^2" },
            { label: "B" as const, textMd: "24 cm^2" },
            { label: "C" as const, textMd: "36 cm^2" },
            { label: "D" as const, textMd: "28 cm^2" },
          ],
          answerDisplayMd: "24 cm^2",
        }}
        jobState="finished"
        {...wiring()}
      />,
    );
    openKey();
    expect(container.textContent).not.toContain("cm^2");
    expect(container.querySelectorAll("sup").length).toBe(5);
  });
});

describe("QuestionCard with a figure", () => {
  const figure = { kind: "circle" as const, radius: { label: "7 cm" } };

  it("shows the figure with the stem, above the options", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        question={{ ...question, figure }}
        jobState="finished"
        {...wiring()}
      />,
    );
    const drawing = screen.getByRole("img", { name: "Lingkaran, jari-jari 7 cm." });
    const options = screen.getByRole("list", { name: "Pilihan jawaban" });
    expect(
      drawing.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows none when the question has none", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        question={{ ...question, figure: null }}
        jobState="finished"
        {...wiring()}
      />,
    );
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("leaves the Pembahasan heading out when there is none", () => {
    renderWithIntl(
      <QuestionCard
        number={1}
        question={{ ...question, explanationMd: "", steps: [] }}
        jobState="finished"
        {...wiring()}
      />,
    );
    openKey();
    expect(screen.queryByText("Pembahasan")).toBeNull();
    expect(screen.getByText("Jawaban akhir")).toBeTruthy();
  });
});

describe("QuestionCard motion", () => {
  it("unfolds the key, turning its arrow with it", () => {
    renderWithIntl(
      <QuestionCard number={1} question={question} jobState="finished" {...wiring()} />,
    );
    openKey();
    expect(screen.getByText("Jawaban akhir").closest(".motion-collapse")).not.toBeNull();
    const arrow = screen
      .getByRole("button", { name: "Kunci dan pembahasan" })
      .querySelector("svg")!;
    expect(arrow.getAttribute("class")).toContain("motion-arrow");
  });
});
