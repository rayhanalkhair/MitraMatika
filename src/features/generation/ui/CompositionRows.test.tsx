// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";
import { CompositionRows, MAX_REQUEST_TOTAL } from "./CompositionRows";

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
  const add = () =>
    screen.getByRole<HTMLButtonElement>("button", {
      name: "Tambah soal berstimulus",
    });

  it("adds a set of three pilihan ganda", async () => {
    const onSetsChange = vi.fn();
    setup({ sets: [], onSetsChange });
    await userEvent.click(add());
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

  it("offers no new set that would pass the total or the remainder", () => {
    setup({ counts: { multiple_choice: 18 }, sets: [], onSetsChange: vi.fn() });
    expect(add().disabled).toBe(true);
    cleanup();
    setup({
      counts: { multiple_choice: 0 },
      sets: [],
      onSetsChange: vi.fn(),
      quota: { limit: 30, remaining: 2 },
    });
    expect(add().disabled).toBe(true);
  });
});
