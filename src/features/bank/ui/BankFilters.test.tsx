// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption, optionsOf } from "@/test/select";
import { bankQuerySchema, type BankQuery } from "../schema/bank-query";
import { BankFilters, type BankFacets } from "./BankFilters";

// jsdom has no matchMedia; the bar asks it whether the panel covers the screen.
beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const ELEMENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOPIC = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const facets: BankFacets = {
  grades: [7, 8],
  elements: [{ id: ELEMENT, name: "Geometri" }],
  topics: [{ id: TOPIC, title: "Teorema Pythagoras" }],
};

const bar = (
  query: BankQuery = bankQuerySchema.parse({}),
  over: { total?: number; matching?: number; locale?: "id" | "en" } = {},
) =>
  renderWithIntl(
    <BankFilters
      query={query}
      facets={facets}
      total={over.total ?? 40}
      matching={over.matching}
    />,
    { locale: over.locale },
  );
const form = () => screen.getByRole<HTMLFormElement>("search");
const openPanel = () => userEvent.click(screen.getByRole("button", { name: /^Filter/ }));
const submitted = () => {
  fireEvent.submit(form());
  return Object.fromEntries(new FormData(form()));
};

describe("BankFilters", () => {
  it("filters render the facets and write the URL query", async () => {
    bar(bankQuerySchema.parse({ grade: "8", q: "luas", sort: "oldest" }));
    await openPanel();
    const grade = screen.getByLabelText("Kelas");
    expect(await optionsOf(grade)).toEqual(["Semua", "Kelas 7", "Kelas 8"]);
    expect(grade.textContent).toBe("Kelas 8");
    expect(screen.getByLabelText("Elemen")).toBeTruthy();
    expect(screen.getByLabelText("Topik")).toBeTruthy();
    expect(screen.getByLabelText("Tingkat kesulitan")).toBeTruthy();
    expect(screen.getByLabelText("Status verifikasi")).toBeTruthy();
    expect(screen.getByLabelText("Urutkan").textContent).toBe("Terlama");
    expect(await optionsOf(screen.getByLabelText("Jenis soal"))).toEqual([
      "Semua",
      "Pilihan ganda",
      "Isian singkat",
      "PG kompleks",
      "Uraian",
      "Menjodohkan",
      "Pilihan ganda beralasan",
    ]);
    expect(await optionsOf(screen.getByLabelText("Tingkat berpikir"))).toEqual([
      "Semua",
      "LOTS",
      "MOTS",
      "HOTS",
    ]);

    expect(form().getAttribute("method")).toBe("get");
    expect(form().getAttribute("action")).toBe("/question-bank");
    // Empty controls are left out of the query; the search text and the choices are kept.
    expect(submitted()).toEqual({ grade: "8", q: "luas", sort: "oldest" });
  });

  it("searches from the box, keeping the other filters and starting at page 1", () => {
    bar(
      bankQuerySchema.parse({
        grade: "8",
        status: "terverifikasi",
        sort: "oldest",
        q: "luas",
        page: "4",
      }),
    );
    const field = screen.getByRole<HTMLInputElement>("searchbox", { name: "Cari soal" });
    expect(field.value).toBe("luas");
    fireEvent.change(field, { target: { value: "keliling" } });
    expect(submitted()).toEqual({
      q: "keliling",
      grade: "8",
      status: "terverifikasi",
      sort: "oldest",
    });
  });

  it("names a filter value that is no longer offered, and keeps posting it", () => {
    const gone = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    bar(bankQuerySchema.parse({ grade: "9", elementId: gone, topicId: gone }));
    for (const label of ["Kelas", "Elemen", "Topik"]) {
      expect(screen.getByLabelText(label).textContent, label).toBe("Tidak diketahui");
    }
    expect(submitted()).toEqual({
      grade: "9",
      elementId: gone,
      topicId: gone,
      sort: "newest",
    });
  });

  it("posts what the teacher chooses under the query's names, dates included", async () => {
    bar();
    await openPanel();
    await chooseOption(screen.getByLabelText("Topik"), "Teorema Pythagoras");
    await chooseOption(screen.getByLabelText("Jenis soal"), "Uraian");
    await chooseOption(screen.getByLabelText("Elemen"), "Geometri");
    await userEvent.type(screen.getByLabelText("Dari tanggal"), "01/11/2026");
    await userEvent.type(screen.getByLabelText("Sampai tanggal"), "30/11/2026");
    await userEvent.click(screen.getByLabelText("Berstimulus saja"));

    expect(submitted()).toEqual({
      topicId: TOPIC,
      type: "essay",
      elementId: ELEMENT,
      from: "2026-11-01",
      to: "2026-11-30",
      stimulus: "1",
      sort: "newest",
    });
  });

  it("keeps a filter without a field, and the search, when the filters are applied", () => {
    bar(
      bankQuerySchema.parse({
        origin: "manual",
        type: "essay",
        level: "hots",
        q: "luas",
      }),
    );
    fireEvent.submit(form());
    const data = new FormData(form());
    expect(data.get("origin")).toBe("manual");
    expect(data.getAll("type")).toEqual(["essay"]);
    expect(data.getAll("level")).toEqual(["hots"]);
    expect(data.get("q")).toBe("luas");
  });

  it("shows one count, of the whole bank or of the matches in it", () => {
    bar(undefined, { total: 150 });
    expect(screen.getByTestId("bank-count").textContent).toBe("150 soal tersimpan");
    cleanup();
    bar(bankQuerySchema.parse({ q: "luas" }), { total: 40, matching: 3 });
    expect(screen.getByTestId("bank-count").textContent).toBe("3 dari 40 soal");
  });

  it("active filters show as removable pills and reset clears them", () => {
    bar(
      bankQuerySchema.parse({
        grade: "8",
        elementId: ELEMENT,
        difficulty: "sulit",
        q: "luas",
        sort: "oldest",
      }),
    );
    const group = screen.getByRole("group", { name: "Filter aktif" });
    const hrefOf = (name: string) =>
      within(group).getByRole("link", { name }).getAttribute("href");
    expect(hrefOf("Hapus filter: Kelas 8")).toBe(
      `/question-bank?elementId=${ELEMENT}&difficulty=sulit&q=luas&sort=oldest`,
    );
    expect(hrefOf("Hapus filter: Geometri")).toContain("grade=8");
    expect(hrefOf("Hapus filter: Geometri")).not.toContain("elementId");
    expect(hrefOf("Hapus filter: Pencarian: luas")).not.toContain("q=");
    expect(hrefOf("Hapus filter: Sulit")).not.toContain("difficulty");
    expect(screen.getByRole("link", { name: "Atur ulang" }).getAttribute("href")).toBe(
      "/question-bank",
    );
  });

  it("shows the question type and level as pills and counts them on the button", () => {
    bar(bankQuerySchema.parse({ type: "essay", level: "lots" }));
    expect(screen.getByRole("link", { name: "Hapus filter: Uraian" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hapus filter: LOTS" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Filter/ }).textContent).toBe("Filter2");
  });

  it("shows the date pills in the viewer's language", () => {
    const query = bankQuerySchema.parse({ from: "2026-11-08", to: "2026-11-09" });
    bar(query);
    expect(
      screen.getByRole("link", { name: "Hapus filter: Dari 8 November 2026" }),
    ).toBeTruthy();
    cleanup();
    bar(query, { locale: "en" });
    expect(
      screen.getByRole("link", { name: "Remove filter: To November 9, 2026" }),
    ).toBeTruthy();
  });

  it("has no pills without filters", () => {
    bar(bankQuerySchema.parse({ sort: "oldest" }));
    expect(screen.queryByRole("group", { name: "Filter aktif" })).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
