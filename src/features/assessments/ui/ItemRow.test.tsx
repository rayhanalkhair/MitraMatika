// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";

const actions = vi.hoisted(() => ({
  moveItemAction: vi.fn(() => Promise.resolve({ ok: true })),
  removeItemAction: vi.fn(() => Promise.resolve({ ok: true })),
  updateItemToLatestAction: vi.fn(() => Promise.resolve({ ok: true, changed: true })),
}));
vi.mock("../actions/edit-items", () => actions);

import type { EditorItem } from "../service/editor-items";
import { ItemRow } from "./ItemRow";

const ITEM: EditorItem = {
  itemId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
  sectionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
  questionId: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1",
  versionId: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
  versionNo: 2,
  points: 0,
  difficulty: "sedang",
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  shortAnswerMd: null,
  state: "ok",
  newerVersionAvailable: false,
  canUpdate: false,
};
const SECTIONS = [
  { id: ITEM.sectionId, title: "A. Pilihan ganda" },
  { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2", title: "B. Uraian" },
];

const run = vi.fn();
function renderRow(
  overrides: Partial<EditorItem> = {},
  props: Partial<Parameters<typeof ItemRow>[0]> = {},
) {
  return renderWithIntl(
    <ol>
      <ItemRow
        item={{ ...ITEM, ...overrides }}
        number={3}
        index={1}
        size={3}
        sections={SECTIONS}
        locked={false}
        busy={false}
        run={run}
        {...props}
      />
    </ol>,
  );
}

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("ItemRow", () => {
  it("shows the pinned question with its number, version, key and options", () => {
    renderRow();
    expect(screen.getByRole("listitem", { name: "Soal 3" })).toBeTruthy();
    expect(screen.getByText("Versi 2")).toBeTruthy();
    expect(screen.getByText("Kunci: B")).toBeTruthy();
    expect(screen.getByText("Sedang")).toBeTruthy();
    expect(screen.queryByText("Ada versi terbaru")).toBeNull();
  });

  it("shows the answer of an isian singkat in place of the options", () => {
    renderRow({ options: [], correctLabel: null, shortAnswerMd: "16 cm" });
    const row = screen.getByRole("listitem", { name: "Soal 3" });
    expect(row.textContent).toContain("Isian singkat");
    expect(row.textContent).toContain("Jawaban akhir: 16 cm");
    expect(screen.queryByText(/Kunci:/)).toBeNull();
  });

  it.each([
    ["isian singkat", { shortAnswerMd: "7,33" }],
    ["uraian", { essayAnswerMd: "Panjangnya 7,33." }],
  ])("states the rule under the answer of an %s", (_name, answer) => {
    const bare = { options: [], correctLabel: null, ...answer };
    renderRow(bare);
    expect(screen.queryByText(/Dibulatkan/)).toBeNull();
    cleanup();
    renderRow({
      ...bare,
      answerRule: {
        rules: { exactness: { kind: "round", places: 2 }, unit: "required" },
        unit: "cm",
      },
    });
    const line = screen.getByText(
      "Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm.",
    );
    expect(line.getAttribute("lang")).toBe("id");
  });

  it("shows the statements and the key of a PG kompleks", () => {
    renderRow({
      options: [],
      correctLabel: null,
      complex: {
        answerMd: "(1) Benar, (2) Salah",
        statements: [
          { label: "1", textMd: "Enam genap." },
          { label: "2", textMd: "Enam prima." },
        ],
      },
    });
    const row = screen.getByRole("listitem", { name: "Soal 3" });
    expect(row.textContent).toContain("PG kompleks");
    expect(row.textContent).toContain("1. Enam genap.");
    expect(row.textContent).toContain("Jawaban akhir: (1) Benar, (2) Salah");
    expect(screen.queryByText(/Kunci:/)).toBeNull();
  });

  it("shows the model answer of an uraian", () => {
    renderRow({ options: [], correctLabel: null, essayAnswerMd: "Sepuluh sentimeter." });
    const row = screen.getByRole("listitem", { name: "Soal 3" });
    expect(row.textContent).toContain("Uraian");
    expect(row.textContent).toContain("Jawaban model: Sepuluh sentimeter.");
  });

  it("shows the reasons of a two-tier question under its options", () => {
    renderRow({
      reason: { correctLabel: "B", options: [{ label: "B", textMd: "Dijumlahkan." }] },
    });
    const row = screen.getByRole("listitem", { name: "Soal 3" });
    expect(row.textContent).toContain("Pilihan ganda beralasan");
    expect(row.textContent).toContain("Alasan: B");
    expect(row.textContent).toContain("B. Dijumlahkan.");
  });
  it("shows both lists and the pairs of a menjodohkan", () => {
    renderRow({
      options: [],
      correctLabel: null,
      matching: {
        answerMd: "(1) B",
        premises: [{ label: "1", textMd: "Enam sisi persegi" }],
        responses: [
          { label: "A", textMd: "balok" },
          { label: "B", textMd: "kubus" },
        ],
      },
    });
    const row = screen.getByRole("listitem", { name: "Soal 3" });
    expect(row.textContent).toContain("Menjodohkan");
    expect(row.textContent).toContain("1. Enam sisi persegi");
    expect(row.textContent).toContain("B. kubus");
    expect(row.textContent).toContain("Jawaban akhir: (1) B");
    expect(screen.getByRole("list", { name: "Pernyataan" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Pilihan" })).toBeTruthy();
  });

  it("always has labelled up and down buttons, 44 px wide, that move within the section", async () => {
    renderRow();
    const up = screen.getByRole("button", { name: "Naikkan soal 3" });
    const down = screen.getByRole("button", { name: "Turunkan soal 3" });
    expect(up.className).toContain("size-11");
    expect(down.className).toContain("size-11");

    await userEvent.click(up);
    const [work, { focus }] = run.mock.calls[0] as [
      () => Promise<unknown>,
      { focus: string[] },
    ];
    await work();
    expect(actions.moveItemAction).toHaveBeenCalledWith({
      itemId: ITEM.itemId,
      toSectionId: ITEM.sectionId,
      toIndex: 0,
    });
    expect(focus).toEqual([`item-${ITEM.itemId}-up`, `item-${ITEM.itemId}-down`]);

    await userEvent.click(down);
    await (run.mock.calls[1][0] as () => Promise<unknown>)();
    expect(actions.moveItemAction).toHaveBeenLastCalledWith({
      itemId: ITEM.itemId,
      toSectionId: ITEM.sectionId,
      toIndex: 2,
    });
  });

  it("works from the keyboard", async () => {
    renderRow();
    const down = screen.getByRole("button", { name: "Turunkan soal 3" });
    down.focus();
    await userEvent.keyboard("{Enter}");
    expect(run).toHaveBeenCalledTimes(1);
    await userEvent.keyboard(" ");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("disables up on the first item of a section and down on the last, but keeps both", () => {
    renderRow({}, { index: 0 });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Naikkan soal 3" }).disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Turunkan soal 3" }).disabled,
    ).toBe(false);
    cleanup();
    renderRow({}, { index: 2 });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Turunkan soal 3" }).disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Naikkan soal 3" }).disabled,
    ).toBe(false);
  });

  it("moves the item to the end of another section with the select", async () => {
    renderRow();
    await chooseOption(
      screen.getByRole("combobox", { name: "Pindahkan soal 3 ke bagian" }),
      "B. Uraian",
    );
    await (run.mock.calls[0][0] as () => Promise<unknown>)();
    expect(actions.moveItemAction).toHaveBeenCalledWith({
      itemId: ITEM.itemId,
      toSectionId: SECTIONS[1].id,
      toIndex: Number.MAX_SAFE_INTEGER,
    });
  });

  it("has no section select when there is only one section", () => {
    renderRow({}, { sections: [SECTIONS[0]] });
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("removes the item", async () => {
    renderRow();
    await userEvent.click(screen.getByRole("button", { name: "Keluarkan soal 3" }));
    await (run.mock.calls[0][0] as () => Promise<unknown>)();
    expect(actions.removeItemAction).toHaveBeenCalledWith({ itemId: ITEM.itemId });
  });

  it("flags a newer version and offers to update only when the question is in the bank", async () => {
    renderRow({ newerVersionAvailable: true, canUpdate: true });
    expect(screen.getByText("Ada versi terbaru")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: "Pakai versi terbaru soal 3" }),
    );
    await (run.mock.calls[0][0] as () => Promise<unknown>)();
    expect(actions.updateItemToLatestAction).toHaveBeenCalledWith({
      itemId: ITEM.itemId,
    });
    cleanup();
    renderRow({ newerVersionAvailable: true, canUpdate: false, state: "unbanked" });
    expect(screen.getByText("Ada versi terbaru")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Pakai versi terbaru/ })).toBeNull();
  });

  it("warns about a trashed and an unbanked question", () => {
    renderRow({ state: "trashed" });
    expect(screen.getByText(/ada di Sampah/)).toBeTruthy();
    cleanup();
    renderRow({ state: "unbanked" });
    expect(screen.getByText(/tidak lagi ada di Bank Soal/)).toBeTruthy();
  });

  it("disables every control while locked or busy", () => {
    renderRow({ newerVersionAvailable: true, canUpdate: true }, { locked: true });
    for (const control of [
      ...screen.getAllByRole("button"),
      screen.getByRole("combobox"),
    ]) {
      expect((control as HTMLButtonElement).disabled).toBe(true);
    }
    cleanup();
    renderRow({}, { busy: true });
    for (const control of screen.getAllByRole("button")) {
      expect((control as HTMLButtonElement).disabled).toBe(true);
    }
  });
});

describe("ItemRow with a figure", () => {
  it("shows the figure under the stem", () => {
    renderRow({ figure: { kind: "circle", radius: { label: "7 cm" } } });
    expect(screen.getByRole("img", { name: "Lingkaran, jari-jari 7 cm." })).toBeTruthy();
  });
});

describe("ItemRow with a picture", () => {
  it("shows the picture small, from the app's own address, with its alt text", () => {
    renderRow({
      illustration: {
        src: "/api/illustrations/dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
        alt: "Gambar ilustrasi: pasar",
        width: 768,
        height: 768,
      },
    });
    const picture = screen.getByRole("img", { name: "Gambar ilustrasi: pasar" });
    expect(picture.getAttribute("src")).toBe(
      "/api/illustrations/dddddddd-dddd-4ddd-8ddd-ddddddddddd1",
    );
    expect(picture.className).toContain("max-w-32");
  });
});
