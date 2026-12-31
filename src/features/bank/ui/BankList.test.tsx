// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/trash/actions/trash", () => ({ trashQuestionAction: vi.fn() }));
import type { BankListItem } from "@/features/bank/service/bank";
import { BankList } from "./BankList";

afterEach(cleanup);

const item = (over: Partial<BankListItem> = {}): BankListItem => ({
  questionId: "11111111-1111-4111-8111-111111111111",
  topicTitle: "Bilangan Bulat",
  objectiveCode: "7.1",
  difficulty: "sedang",
  type: "multiple_choice",
  status: "terverifikasi",
  stemExcerptMd: "Hitung $2+2$.",
  versionNo: 1,
  bankedAt: "2026-11-08T20:30:00.000Z",
  ...over,
});

describe("BankList", () => {
  it("makes the whole card one link with no nested interactive element and keeps the global focus outline", () => {
    renderWithIntl(<BankList items={[item()]} bankTotal={1} />);
    const link = screen.getByRole("link");
    expect(link.querySelector("a, button, input")).toBeNull();
    // A link must keep its focus-visible outline: the class that removes it must be absent.
    expect(link.className).not.toContain("outline-none");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it("leads with the question text, clamped to two lines, then the tags", () => {
    renderWithIntl(<BankList items={[item({ level: "mots" })]} bankTotal={1} />);
    const link = screen.getByRole("link");
    const text = link.firstElementChild!;
    expect(text.textContent).toContain("Hitung");
    expect(text.className).toContain("line-clamp-2");
    const tags = within(link)
      .getAllByRole("listitem")
      .map((tag) => tag.textContent);
    expect(tags).toEqual(["Bilangan Bulat", "TP-7.1", "Pilihan ganda", "MOTS", "Sedang"]);
  });

  it("keeps a blank line in the stem from using up the two lines", () => {
    renderWithIntl(
      <BankList
        items={[item({ stemExcerptMd: "Perhatikan data.\n\nBerapa mediannya?" })]}
        bankTotal={1}
      />,
    );
    expect(screen.getByRole("link").firstElementChild!.textContent).toBe(
      "Perhatikan data. Berapa mediannya?",
    );
  });

  it("shows no level tag on a question without a level", () => {
    renderWithIntl(<BankList items={[item()]} bankTotal={1} />);
    expect(screen.queryByText(/^(LOTS|MOTS|HOTS)$/)).toBeNull();
  });

  it("puts a badge only on an exception", () => {
    renderWithIntl(<BankList items={[item()]} bankTotal={1} />);
    expect(screen.queryByText("Terverifikasi otomatis")).toBeNull();
    cleanup();
    renderWithIntl(
      <BankList items={[item({ status: "ketidaksesuaian" })]} bankTotal={1} />,
    );
    expect(screen.getByText("Bertentangan")).toBeTruthy();
  });

  it("renders a linked row with topic, TP, difficulty, type, date and excerpt", () => {
    renderWithIntl(<BankList items={[item()]} bankTotal={1} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(
      "/question-bank/11111111-1111-4111-8111-111111111111",
    );
    expect(link.className).toContain("min-h-11");
    const text = link.textContent;
    expect(text).toContain("Bilangan Bulat");
    expect(text).toContain("TP-7.1");
    expect(text).toContain("Sedang");
    expect(text).toContain("Pilihan ganda");
    expect(text).toContain("Disimpan 9 November 2026");
    expect(link.querySelector(".katex")).not.toBeNull();
  });

  it("tags an isian singkat with its type", () => {
    renderWithIntl(<BankList items={[item({ type: "short_answer" })]} bankTotal={1} />);
    const text = screen.getByRole("link").textContent;
    expect(text).toContain("Isian singkat");
    expect(text).not.toContain("Pilihan ganda");
  });

  it("shows the TP code once when the code already starts with TP-", () => {
    renderWithIntl(
      <BankList items={[item({ objectiveCode: "TP-08-GEO-01" })]} bankTotal={1} />,
    );
    const text = screen.getByRole("link").textContent;
    expect(text).toContain("TP-08-GEO-01");
    expect(text).not.toContain("TP TP-");
    expect(text.match(/TP-08-GEO-01/g)).toHaveLength(1);
  });

  it("omits the TP when there is none", () => {
    renderWithIntl(<BankList items={[item({ objectiveCode: null })]} bankTotal={1} />);
    expect(screen.getByRole("link").textContent).not.toContain("TP-");
  });

  it("renders one link per item", () => {
    renderWithIntl(
      <BankList
        items={[
          item(),
          item({
            questionId: "22222222-2222-4222-8222-222222222222",
            status: "ketidaksesuaian",
          }),
        ]}
        bankTotal={2}
      />,
    );
    expect(screen.getAllByRole("link")).toHaveLength(2);
    expect(screen.getByText("Bertentangan")).toBeTruthy();
  });

  it("shows the empty state with its hint", () => {
    renderWithIntl(<BankList items={[]} bankTotal={0} />);
    expect(screen.getByText("Belum ada soal di Bank Soal")).toBeTruthy();
    expect(
      screen.getByText("Setujui soal di halaman tinjau lalu pilih Simpan ke Bank Soal."),
    ).toBeTruthy();
    const create = screen.getByRole("link", { name: "Buat soal" });
    expect(create.getAttribute("href")).toBe("/generate");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });

  it('no-match state shows "no questions match" with reset', () => {
    renderWithIntl(<BankList items={[]} bankTotal={12} resetHref="/question-bank" />);
    expect(screen.getByText("Tidak ada soal yang cocok")).toBeTruthy();
    expect(screen.queryByText("Belum ada soal di Bank Soal")).toBeNull();
    expect(
      screen.getByRole("link", { name: "Atur ulang filter" }).getAttribute("href"),
    ).toBe("/question-bank");
  });

  it("shows the date in the viewer's timezone and language", () => {
    renderWithIntl(<BankList items={[item()]} bankTotal={1} />, {
      locale: "en",
      timeZone: "UTC",
    });
    expect(screen.getByRole("link").textContent).toContain("November 8, 2026");
  });

  it("gives each card a menu button, outside the link, that moves the question to the trash", () => {
    renderWithIntl(
      <BankList
        items={[item(), item({ questionId: "q2", topicTitle: "Pecahan" })]}
        bankTotal={2}
      />,
    );
    const menu = screen.getByRole("button", { name: "Pindahkan ke Sampah: Pecahan" });
    expect(menu.closest("a")).toBeNull();
    expect(menu.className).toContain("size-11");
    expect(
      screen.getByRole("button", { name: "Pindahkan ke Sampah: Bilangan Bulat" }),
    ).toBeTruthy();
  });
});

describe("BankList with a stimulus set", () => {
  it("shows the questions of a set as one group under its stimulus", () => {
    const stimulus = { id: "s", excerptMd: "Tarif parkir di pasar." };
    renderWithIntl(
      <BankList
        items={[
          item({ stimulus }),
          item({ questionId: "22222222-2222-4222-8222-222222222222" }),
          item({ questionId: "33333333-3333-4333-8333-333333333333", stimulus }),
        ]}
        bankTotal={3}
      />,
    );
    const set = screen.getByRole("group", { name: "Soal berstimulus" });
    expect(set.textContent).toContain("Tarif parkir di pasar.");
    expect(within(set).getAllByRole("link")).toHaveLength(2);
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });
});

describe("BankList as a table", () => {
  const table = (items: BankListItem[]) =>
    renderWithIntl(<BankList items={items} bankTotal={items.length} view="list" />);

  it("has a column for each fact and one row per question", () => {
    table([item({ level: "mots" })]);
    const list = screen.getByRole("table", { name: "Bank Soal" });
    expect(
      within(list)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Soal", "Jenis", "Tingkat", "Status", "Disimpan", "Aksi"]);
    const cells = within(list)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    expect(cells[0]).toContain("Bilangan Bulat");
    expect(cells.slice(1, 5)).toEqual([
      "Pilihan ganda",
      "MOTS · Sedang",
      "Lolos",
      "9 Nov 2026",
    ]);
  });

  it("links the question's text to its page, on one line", () => {
    table([item({ stemExcerptMd: "Perhatikan data.\n\n$$x^2$$" })]);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(
      "/question-bank/11111111-1111-4111-8111-111111111111",
    );
    expect(link.textContent).toContain("Perhatikan data. ");
    expect(link.querySelector(".katex")).not.toBeNull();
    expect(link.querySelector(".katex-display")).toBeNull();
  });

  it("flags an exception and keeps the trash button", () => {
    table([item({ status: "ketidaksesuaian" })]);
    expect(screen.getByText("Bertentangan")).toBeTruthy();
    expect(screen.queryByText("Lolos")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Pindahkan ke Sampah: Bilangan Bulat" }),
    ).toBeTruthy();
  });

  it("keeps the questions of a set together under a labelled row", () => {
    const stimulus = { id: "s", excerptMd: "Tarif parkir di pasar." };
    table([
      item({ stimulus }),
      item({ questionId: "22222222-2222-4222-8222-222222222222" }),
      item({ questionId: "33333333-3333-4333-8333-333333333333", stimulus }),
    ]);
    const set = screen.getByRole("rowgroup", { name: /Soal berstimulus/ });
    expect(set.textContent).toContain("Tarif parkir di pasar.");
    expect(within(set).getAllByRole("link")).toHaveLength(2);
  });

  it("shows the same empty state as the cards", () => {
    renderWithIntl(<BankList items={[]} bankTotal={0} view="list" />);
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("Belum ada soal di Bank Soal")).toBeTruthy();
  });
});
