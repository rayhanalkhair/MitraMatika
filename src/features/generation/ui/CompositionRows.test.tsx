// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { COMPOSITION_KINDS } from "@/lib/question-types";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";
import {
  CompositionRows,
  MAX_REQUEST_TOTAL,
  type StimulusSetRow,
} from "./CompositionRows";

afterEach(cleanup);

const rows = [{ type: "multiple_choice" as const }];

function setup(over: Partial<Parameters<typeof CompositionRows>[0]> = {}) {
  const onChange = vi.fn();
  const view = renderWithIntl(
    <CompositionRows
      rows={rows}
      counts={{ multiple_choice: 5 }}
      onChange={onChange}
      quota={{ limit: 30, remaining: 30 }}
      {...over}
    />,
  );
  return { onChange, ...view };
}

describe("CompositionRows", () => {
  it("shows one row per enabled type with its count, the total and the remainder", () => {
    setup();
    const row = screen.getByRole("group", { name: "Pilihan ganda" });
    expect(within(row).getByText("5")).toBeTruthy();
    expect(screen.getByText("Total 5 soal")).toBeTruthy();
    expect(screen.getByText("Sisa hari ini: 30 dari 30 soal")).toBeTruthy();
  });

  it("puts the total, the day's remainder and the add button in the card's head", () => {
    setup({ onSetsChange: vi.fn() });
    const heading = screen.getByRole("heading", { level: 3, name: "Jumlah soal" });
    const head = heading.parentElement!;
    for (const part of [
      screen.getByText("Total 5 soal"),
      screen.getByText("Sisa hari ini: 30 dari 30 soal"),
      screen.getByRole("button", { name: "Tambah jenis soal" }),
    ]) {
      expect(head.contains(part)).toBe(true);
    }
    expect(head.contains(screen.getByRole("group", { name: "Pilihan ganda" }))).toBe(
      false,
    );
  });

  it("marks each kind, in its row and in the menu, with an icon", async () => {
    setup({ onSetsChange: vi.fn() });
    const row = screen.getByRole("group", { name: "Pilihan ganda" });
    expect(row.querySelector("svg.lucide-circle-dot")).not.toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tambah jenis soal" }));
    const set = await screen.findByRole("menuitem", { name: "Soal berstimulus" });
    expect(set.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("steps the count up and down by one", async () => {
    const { onChange } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Tambah Pilihan ganda" }));
    expect(onChange).toHaveBeenLastCalledWith("multiple_choice", 6);
    await userEvent.click(screen.getByRole("button", { name: "Kurangi Pilihan ganda" }));
    expect(onChange).toHaveBeenLastCalledWith("multiple_choice", 4);
  });

  it("keeps the stepper buttons at least 44 px", () => {
    setup();
    for (const name of ["Tambah Pilihan ganda", "Kurangi Pilihan ganda"]) {
      const button = screen.getByRole("button", { name });
      expect(button.className).toContain("min-h-11");
      expect(button.className).toContain("min-w-11");
    }
  });

  it("cannot go below 0 for a row or above 20 in total", () => {
    setup({ counts: { multiple_choice: MAX_REQUEST_TOTAL } });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Tambah Pilihan ganda" })
        .disabled,
    ).toBe(true);
    cleanup();
    setup({ counts: { multiple_choice: 0 } });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Kurangi Pilihan ganda" })
        .disabled,
    ).toBe(true);
  });

  it("stops adding at the remainder of the day", () => {
    setup({
      counts: { multiple_choice: 3 },
      quota: { limit: 30, remaining: 3 },
    });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Tambah Pilihan ganda" })
        .disabled,
    ).toBe(true);
  });

  it("says so when the total is over the remainder", () => {
    setup({
      counts: { multiple_choice: 5 },
      quota: { limit: 30, remaining: 3 },
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "Sisa Anda hari ini hanya 3 soal. Kurangi jumlahnya.",
    );
  });

  it("says so when nothing is left today", () => {
    setup({ quota: { limit: 30, remaining: 0 } });
    expect(screen.getByRole("alert").textContent).toBe(
      "Batas harian sudah terpakai. Coba lagi besok.",
    );
  });

  it("names the remainder only when it is known", () => {
    setup({ quota: null });
    expect(screen.queryByText(/Sisa hari ini/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("stimulus sets", () => {
  // The set is offered in the menu of other question kinds.
  const add = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Tambah jenis soal" }));
    return screen.findByRole("menuitem", { name: "Soal berstimulus" });
  };

  it("adds a set of three pilihan ganda", async () => {
    const onSetsChange = vi.fn();
    setup({ sets: [], onSetsChange });
    await userEvent.click(await add());
    expect(onSetsChange).toHaveBeenCalledWith([
      { id: 1, kind: "multiple_choice", count: 3 },
    ]);
  });

  it("counts toward the total", () => {
    setup({
      counts: { multiple_choice: 5 },
      sets: [{ id: 1, kind: "multiple_choice", count: 4 }],
      onSetsChange: vi.fn(),
    });
    expect(screen.getByText("Total 9 soal")).toBeTruthy();
    const set = screen.getByRole("group", { name: "Soal berstimulus 1" });
    expect(within(set).getByText("4")).toBeTruthy();
  });

  it("keeps a set between three and what its type allows", async () => {
    const onSetsChange = vi.fn();
    setup({ sets: [{ id: 1, kind: "essay", count: 3 }], onSetsChange });
    const button = (name: string) =>
      screen.getByRole<HTMLButtonElement>("button", { name });
    expect(button("Kurangi Soal berstimulus 1").disabled).toBe(true);
    expect(button("Tambah Soal berstimulus 1").disabled).toBe(true);
    await userEvent.click(button("Hapus Soal berstimulus 1"));
    expect(onSetsChange).toHaveBeenCalledWith([]);
  });

  it("brings the count down when the set changes to a smaller type", async () => {
    const onSetsChange = vi.fn();
    setup({ sets: [{ id: 2, kind: "multiple_choice", count: 5 }], onSetsChange });
    await chooseOption(
      screen.getByRole("combobox", { name: "Jenis soal berstimulus 1" }),
      "Uraian",
    );
    expect(onSetsChange).toHaveBeenCalledWith([{ id: 2, kind: "essay", count: 3 }]);
  });

  it("finds a set's kind by typing, the list being long", async () => {
    setup({
      sets: [{ id: 1, kind: "multiple_choice", count: 3 }],
      onSetsChange: vi.fn(),
    });

    await userEvent.click(
      screen.getByRole("combobox", { name: "Jenis soal berstimulus 1" }),
    );

    expect(await screen.findByRole("combobox", { name: "Cari pilihan" })).toBeTruthy();
  });

  it("offers no new set that would pass the total or the remainder", async () => {
    setup({ counts: { multiple_choice: 18 }, sets: [], onSetsChange: vi.fn() });
    expect((await add()).getAttribute("aria-disabled")).toBe("true");
    cleanup();
    setup({
      counts: { multiple_choice: 0 },
      sets: [],
      onSetsChange: vi.fn(),
      quota: { limit: 30, remaining: 2 },
    });
    expect((await add()).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("the kinds shown", () => {
  const allRows = COMPOSITION_KINDS.map((type) => ({ type }));

  function Harness({ start = {} }: { start?: Record<string, number> }) {
    const [counts, setCounts] = useState<Record<string, number>>({
      multiple_choice: 5,
      ...start,
    });
    const [sets, setSets] = useState<StimulusSetRow[]>([]);
    return (
      <>
        <CompositionRows
          rows={allRows}
          counts={counts}
          onChange={(type, count) => {
            setCounts((current) => ({ ...current, [type]: count }));
          }}
          quota={{ limit: 30, remaining: 30 }}
          sets={sets}
          onSetsChange={setSets}
        />
        <output data-testid="counts">{JSON.stringify(counts)}</output>
      </>
    );
  }

  const shownRows = () =>
    screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"));
  const trigger = () => screen.getByRole("button", { name: "Tambah jenis soal" });
  const countOf = (group: string, count: string) =>
    within(screen.getByRole("group", { name: group })).getByText(count);
  const pick = async (name: string) => {
    await userEvent.click(trigger());
    await userEvent.click(await screen.findByRole("menuitem", { name }));
  };

  it("starts with pilihan ganda, isian singkat and uraian", () => {
    renderWithIntl(<Harness />);
    expect(shownRows()).toEqual(["Pilihan ganda", "Isian singkat", "Uraian"]);
    expect(screen.queryByRole("button", { name: "Hapus Pilihan ganda" })).toBeNull();
    expect(screen.queryByText(/siswa menuliskan cara/)).toBeNull();
  });

  it("offers the other kinds and a set in the menu", async () => {
    renderWithIntl(<Harness />);
    await userEvent.click(trigger());
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Hitungan",
      "PG kompleks: pilih semua",
      "PG kompleks: Benar/Salah",
      "PG kompleks: Sesuai/Tidak sesuai",
      "Menjodohkan",
      "Pilihan ganda beralasan",
      "Soal berstimulus",
    ]);
  });

  it("adds a picked kind with one question and focuses its count", async () => {
    renderWithIntl(<Harness />);
    await pick("Hitungan");
    expect(screen.getByTestId("counts").textContent).toContain('"hitungan":1');
    await waitFor(() => {
      expect(document.activeElement).toBe(countOf("Hitungan", "1"));
    });
    expect(screen.getByText(/siswa menuliskan cara/)).toBeTruthy();
  });

  it("focuses the count of a set added from the menu", async () => {
    renderWithIntl(<Harness />);
    await pick("Soal berstimulus");
    await waitFor(() => {
      expect(document.activeElement).toBe(countOf("Soal berstimulus 1", "3"));
    });
  });

  it("gives the focus back to the button when the menu is closed with Escape", async () => {
    renderWithIntl(<Harness />);
    await userEvent.click(trigger());
    await screen.findAllByRole("menuitem");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger());
    });
    expect(screen.queryByRole("menuitem")).toBeNull();
  });

  it("removes a kind: none asked for, row hidden, focus on the menu button", async () => {
    renderWithIntl(<Harness start={{ essay: 2 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Hapus Uraian" }));
    expect(screen.getByTestId("counts").textContent).toContain('"essay":0');
    expect(shownRows()).toEqual(["Pilihan ganda", "Isian singkat"]);
    expect(document.activeElement).toBe(trigger());
    await userEvent.click(trigger());
    expect(await screen.findByRole("menuitem", { name: "Uraian" })).toBeTruthy();
  });

  it("keeps a row the teacher counted down to nothing", async () => {
    renderWithIntl(<Harness />);
    await pick("Menjodohkan");
    await userEvent.click(screen.getByRole("button", { name: "Kurangi Menjodohkan" }));
    expect(countOf("Menjodohkan", "0")).toBeTruthy();
  });

  it.each([
    ["short_answer", "Isian singkat"],
    ["hitungan", "Hitungan"],
    ["multi_select", "PG kompleks: pilih semua"],
    ["true_false", "PG kompleks: Benar/Salah"],
    ["agree", "PG kompleks: Sesuai/Tidak sesuai"],
    ["essay", "Uraian"],
    ["matching", "Menjodohkan"],
    ["two_tier", "Pilihan ganda beralasan"],
  ])("shows the row of a %s count from the link", (kind, label) => {
    renderWithIntl(<Harness start={{ [kind]: 2 }} />);
    expect(countOf(label, "2")).toBeTruthy();
  });
});
