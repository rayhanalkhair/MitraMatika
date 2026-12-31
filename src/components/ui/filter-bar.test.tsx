// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";
import { DatePicker } from "./date-picker";
import { FilterBar, FilterField, type FilterBarProps } from "./filter-bar";
import { Select } from "./select";

let wide = true;
let listeners: ((event: { matches: boolean }) => void)[] = [];
beforeEach(() => {
  wide = true;
  listeners = [];
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener: (_: string, fn: (typeof listeners)[number]) => listeners.push(fn),
    removeEventListener: (_: string, fn: (typeof listeners)[number]) => {
      listeners = listeners.filter((x) => x !== fn);
    },
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function bar(over: Partial<FilterBarProps> = {}) {
  return renderWithIntl(
    <FilterBar
      action="/things"
      label="Cari barang"
      hidden={[["tab", "a"]]}
      search={{ name: "q", label: "Cari", placeholder: "Cari kata" }}
      fields={
        <>
          <FilterField label="Kelas" htmlFor="grade">
            <Select
              id="grade"
              name="grade"
              defaultValue=""
              options={[
                { value: "", label: "Semua" },
                { value: "8", label: "Kelas 8" },
              ]}
            />
          </FilterField>
          <FilterField label="Dari tanggal" htmlFor="from">
            <DatePicker id="from" name="from" />
          </FilterField>
        </>
      }
      activeCount={0}
      chips={[]}
      count="1.583 soal"
      actions={<button type="button">Aksi</button>}
      {...over}
    />,
  );
}

const form = () => screen.getByRole<HTMLFormElement>("search", { name: "Cari barang" });
const toggle = () => screen.getByRole("button", { name: /^Filter/ });
const panel = () => screen.queryByRole("group", { name: "Filter" });
const submitted = () => {
  fireEvent.submit(form());
  return Object.fromEntries(new FormData(form()));
};

describe("FilterBar", () => {
  it("is a GET form with the search, the count and the actions on one line", () => {
    bar();
    expect(form().method).toBe("get");
    expect(form().getAttribute("action")).toBe("/things");
    expect(screen.getByRole("searchbox", { name: "Cari" })).toBeTruthy();
    expect(screen.getByText("1.583 soal")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Aksi" })).toBeTruthy();
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(toggle().textContent).toBe("Filter");
    expect(panel()).toBeNull();
    // Enter in the search box submits: the form has a submit button, hidden or not.
    expect(form().querySelector('button[type="submit"]')).not.toBeNull();
  });

  it("leaves empty fields out of the query and carries the hidden ones", async () => {
    bar();
    expect(submitted()).toEqual({ tab: "a" });
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "luas" } });
    await userEvent.click(toggle());
    await chooseOption(screen.getByLabelText("Kelas"), "Kelas 8");
    await userEvent.type(screen.getByLabelText("Dari tanggal"), "01/12/2026");
    // The disabled state is only for the moment of submitting.
    await waitFor(() => {
      expect(form().querySelectorAll("input:disabled")).toHaveLength(0);
    });
    expect(submitted()).toEqual({
      tab: "a",
      q: "luas",
      grade: "8",
      from: "2026-12-01",
    });
  });

  it("shows the number of active filters on the button", () => {
    bar({ activeCount: 2 });
    expect(toggle().textContent).toBe("Filter2");
  });

  it("opens the panel on its first field and applies with Terapkan", async () => {
    bar();
    await userEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    const open = panel()!;
    expect(document.activeElement).toBe(within(open).getByLabelText("Kelas"));
    expect(
      within(open).getByRole<HTMLButtonElement>("button", { name: "Terapkan" }).type,
    ).toBe("submit");
  });

  it("closes the panel when the filters are applied", async () => {
    bar();
    await userEvent.click(toggle());
    fireEvent.submit(form());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
  });

  it("restores what was applied on Batal and on Escape, and gives focus back", async () => {
    const user = userEvent.setup();
    bar();
    await user.click(toggle());
    await chooseOption(screen.getByLabelText("Kelas"), "Kelas 8", user);
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(panel()).toBeNull();
    expect(document.activeElement).toBe(toggle());
    expect(submitted()).toEqual({ tab: "a" });

    await user.click(toggle());
    await user.type(screen.getByLabelText("Dari tanggal"), "01/12/2026");
    await user.keyboard("{Escape}");
    expect(panel()).toBeNull();
    expect(screen.getByLabelText<HTMLInputElement>("Dari tanggal").value).toBe("");
  });

  it("closes an open dropdown or calendar on Escape before the panel", async () => {
    const user = userEvent.setup();
    bar();
    await user.click(toggle());

    await user.click(screen.getByLabelText("Kelas"));
    await screen.findByRole("listbox");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    expect(panel()).not.toBeNull();

    await user.click(screen.getByRole("button", { name: "Pilih tanggal" }));
    await screen.findByRole("dialog", { name: "Pilih tanggal" });
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(panel()).not.toBeNull();
  });

  it("is a modal sheet on a phone, keeps Tab inside, and leaves it when the screen grows", async () => {
    wide = false;
    const user = userEvent.setup();
    bar();
    await user.click(toggle());
    const sheet = screen.getByRole("dialog", { name: "Filter" });
    expect(sheet.getAttribute("aria-modal")).toBe("true");
    within(sheet).getByRole("button", { name: "Terapkan" }).focus();
    await user.tab();
    expect(document.activeElement).toBe(
      within(sheet).getByRole("button", { name: "Tutup filter" }),
    );
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(
      within(sheet).getByRole("button", { name: "Terapkan" }),
    );
    act(() => {
      for (const fn of listeners) fn({ matches: true });
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(panel()).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Batal" }));
    expect(panel()).toBeNull();
  });

  it("shows active filters as removable chips while the panel is closed", async () => {
    bar({
      chips: [{ key: "grade", label: "Kelas 8", href: "/things?tab=a" }],
      resetHref: "/things",
    });
    const chips = screen.getByRole("group", { name: "Filter aktif" });
    expect(
      within(chips)
        .getByRole("link", { name: "Hapus filter: Kelas 8" })
        .getAttribute("href"),
    ).toBe("/things?tab=a");
    expect(screen.getByRole("link", { name: "Atur ulang" }).getAttribute("href")).toBe(
      "/things",
    );
    await userEvent.click(toggle());
    expect(screen.queryByRole("group", { name: "Filter aktif" })).toBeNull();
  });

  it("has no chips and no reset without filters", () => {
    bar();
    expect(screen.queryByRole("group", { name: "Filter aktif" })).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
