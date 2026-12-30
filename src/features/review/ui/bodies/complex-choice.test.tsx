// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { ComplexMistakes, ComplexStatements } from "./complex-choice";

afterEach(cleanup);

const statements = [
  { textMd: "6 genap.", correct: true },
  { textMd: "6 prima.", correct: false, mistakeMd: "Salah arti prima." },
  { textMd: "6 habis dibagi 3.", correct: true },
];

const rows = () => screen.getAllByRole("row").slice(1);
const marked = () =>
  rows().map(
    (row) => row.querySelector("[data-marked]")?.getAttribute("data-marked") ?? null,
  );

describe("ComplexStatements", () => {
  it.each([
    ["true_false", ["Pernyataan", "Benar", "Salah"]],
    ["agree", ["Pernyataan", "Sesuai", "Tidak sesuai"]],
    ["multi_select", ["Pilihan", "Dipilih"]],
  ] as const)("is a real table with headers for %s", (variant, headers) => {
    renderWithIntl(
      <ComplexStatements question={{ variant, statements }} showKey={false} />,
    );
    expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(
      headers,
    );
    expect(rows()).toHaveLength(3);
    expect(within(rows()[0]).getByRole("rowheader").textContent).toContain("6 genap.");
    expect(marked()).toEqual([null, null, null]);
    expect(screen.queryByText("Kunci")).toBeNull();
  });

  it("marks the column of the key, in words as well", () => {
    renderWithIntl(
      <ComplexStatements question={{ variant: "true_false", statements }} showKey />,
    );
    expect(marked()).toEqual(["true", "false", "true"]);
    expect(screen.getAllByText("Kunci")).toHaveLength(3);
  });

  it("letters the options of a multi_select and says to choose all", () => {
    renderWithIntl(
      <ComplexStatements question={{ variant: "multi_select", statements }} showKey />,
    );
    expect(screen.getByText("Pilih semua jawaban yang benar.")).toBeTruthy();
    expect(within(rows()[1]).getByRole("rowheader").textContent).toContain("B.");
    expect(marked()).toEqual(["true", null, "true"]);
  });
});

describe("ComplexMistakes", () => {
  it("lists the notes of the wrong statements", () => {
    const { container } = renderWithIntl(
      <ComplexMistakes question={{ variant: "true_false", statements }} inline />,
    );
    expect(container.querySelectorAll("li")).toHaveLength(1);
    expect(container.textContent).toContain("2.");
    expect(container.textContent).toContain("Salah arti prima.");
  });

  it("shows nothing without notes", () => {
    const { container } = renderWithIntl(
      <ComplexMistakes
        question={{ variant: "true_false", statements: [statements[0]] }}
      />,
    );
    expect(container.innerHTML).toBe("");
  });
});

describe("ComplexStatements on a phone", () => {
  // Widths are CSS: the classes are what a unit test can see. The browser run measures the result.
  it("gives the tick columns less width, so numbers in a statement stay whole", () => {
    renderWithIntl(
      <ComplexStatements question={{ variant: "true_false", statements }} />,
    );
    for (const name of ["Benar", "Salah"]) {
      const column = screen.getByRole("columnheader", { name });
      expect(column.className).toContain("w-13");
      expect(column.className).toContain("sm:w-18");
    }
    expect(screen.getAllByRole("rowheader")[0].className).toContain("px-1.5");
  });
});
