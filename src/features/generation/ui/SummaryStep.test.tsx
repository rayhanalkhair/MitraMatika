// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FormProvider, useForm } from "react-hook-form";
import {
  generationFormDefaults,
  type GenerationFormValues,
} from "@/features/generation/schema/request-input";
import { renderWithIntl } from "@/test/intl";
import { RequestSummary } from "./SummaryStep";

afterEach(cleanup);

const topics = [{ stableKey: "spldv", title: "SPLDV", element: { name: "Aljabar" } }];
const materials = [
  {
    id: "m1",
    title: "Buku SPLDV",
    pageCount: 12,
    sections: [
      { id: "s1", title: "Bab 1", pageStart: 1, pageEnd: 3 },
      { id: "s2", title: "Bab 2", pageStart: 4, pageEnd: 6 },
    ],
  },
];

function setup(
  values: Partial<GenerationFormValues> = {},
  props: Partial<Parameters<typeof RequestSummary>[0]> = {},
) {
  function Harness() {
    const form = useForm<GenerationFormValues>({
      defaultValues: { ...generationFormDefaults("spldv"), ...values },
    });
    return (
      <FormProvider {...form}>
        <RequestSummary
          topics={topics}
          materials={materials}
          quota={{ limit: 30, remaining: 20 }}
          pictures
          {...props}
        />
      </FormProvider>
    );
  }
  renderWithIntl(<Harness />);
}

// The pairs as the teacher reads them.
const lines = () =>
  [...document.querySelectorAll("dt")].map(
    (term) => `${term.textContent}: ${term.nextElementSibling?.textContent ?? ""}`,
  );

describe("RequestSummary", () => {
  it("shows every choice of a topic request", () => {
    setup({
      count: "11",
      shortAnswer: "2",
      essay: "1",
      sets: ["essay:3"],
      difficulty: "sulit",
      level: "hots",
      style: "langsung",
      figures: "off",
      pictures: "on",
    });
    expect(lines()).toEqual([
      "Kelas: Kelas 8",
      "Sumber soal: Topik kurikulum",
      "Elemen: Aljabar",
      "Topik: SPLDV",
      "Pilihan ganda: 5 soal",
      "Isian singkat: 2 soal",
      "Uraian: 1 soal",
      "Soal berstimulus 1: Uraian, 3 soal",
      "Jumlah soal: 11 soal",
      "Tingkat kesulitan: Sulit",
      "Tingkat berpikir: HOTS",
      "Gaya soal: Langsung",
      "Gambar: Tanpa gambar",
      "Gambar ilustrasi: Ya",
    ]);
    expect(screen.getByText("Sisa setelah permintaan ini: 9 dari 30 soal")).toBeTruthy();
  });

  it.each([
    [{ materialScope: "all" as const }, "Buku SPLDV · Seluruh dokumen"],
    [
      { materialScope: "sections" as const, sectionIds: ["s2", "s1"] },
      "Buku SPLDV · Bab: Bab 1; Bab 2",
    ],
    [
      { materialScope: "pages" as const, pages: "1-3, 5" },
      "Buku SPLDV · Halaman: 1-3, 5",
    ],
  ])("names the material and what is used of it (%o)", (chosen, source) => {
    setup({ source: "material", materialId: "m1", ...chosen });
    expect(lines()).toContain(`Sumber soal: ${source}`);
  });

  it("says a material request has no figures and no pictures", () => {
    setup({ source: "material", materialId: "m1", figures: "auto", pictures: "on" });
    expect(lines()).toContain("Gambar: Tidak dipakai");
    expect(lines()).toContain("Gambar ilustrasi: Tidak dipakai");
  });

  it("gives the split alone for the mixed levels, so the line stays short", () => {
    setup({ count: "5", level: "mix" });
    expect(lines()).toContain("Tingkat berpikir: 1 LOTS, 2 MOTS, 2 HOTS");
  });

  it("marks each kind with its icon and Ubah with a pencil", () => {
    setup({ count: "6", shortAnswer: "1", sets: ["essay:3"] }, { onEdit: vi.fn() });
    const iconOf = (term: string) =>
      [...document.querySelectorAll("dt")]
        .find((node) => node.textContent === term)!
        .querySelector("svg[aria-hidden='true']");
    for (const term of ["Pilihan ganda", "Isian singkat", "Soal berstimulus 1"]) {
      expect(iconOf(term), term).not.toBeNull();
    }
    expect(iconOf("Kelas")).toBeNull();
    for (const name of ["Ubah bagian Topik", "Ubah bagian Soal"]) {
      const button = screen.getByRole("button", { name });
      expect(button.querySelector("svg.lucide-pencil")).not.toBeNull();
    }
  });

  it("leaves out the pictures line when the feature is off", () => {
    setup({}, { pictures: false });
    expect(lines().join("\n")).not.toContain("Gambar ilustrasi");
  });

  it("says what is not chosen yet", () => {
    setup({ topic: "" });
    expect(lines()).toContain("Elemen: Belum dipilih");
    expect(lines()).toContain("Topik: Belum dipilih");
  });

  it("offers Ubah per section only when it can open a step", async () => {
    setup();
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    const onEdit = vi.fn();
    setup({}, { onEdit });
    await userEvent.click(screen.getByRole("button", { name: "Ubah bagian Topik" }));
    await userEvent.click(screen.getByRole("button", { name: "Ubah bagian Soal" }));
    expect(onEdit.mock.calls).toEqual([["topic"], ["questions"]]);
  });
});
