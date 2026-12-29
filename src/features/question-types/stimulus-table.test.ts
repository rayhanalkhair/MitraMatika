import { describe, expect, it } from "vitest";
import type { FigureSpec } from "@/features/figures/spec";
import { liftMarkdownTable } from "./stimulus-table";

const BODY = [
  "Guru mencatat jumlah buah yang dibawa 4 siswa:",
  "",
  "| Siswa | Jumlah buah |",
  "|-------|:-----------:|",
  "| Ani   | 2           |",
  "| Budi  | 3           |",
  "| Cici  | 2           |",
  "| Dodi  | 4           |",
  "",
  "Data ini dipakai untuk soal berikut.",
].join("\n");

describe("liftMarkdownTable", () => {
  it("turns a Markdown table in the text into a table figure", () => {
    const lifted = liftMarkdownTable({ bodyMd: BODY, figure: null });
    expect(lifted.figure).toEqual({
      kind: "table",
      headers: ["Siswa", "Jumlah buah"],
      rows: [
        ["Ani", "2"],
        ["Budi", "3"],
        ["Cici", "2"],
        ["Dodi", "4"],
      ],
    });
    expect(lifted.bodyMd).toBe(
      "Guru mencatat jumlah buah yang dibawa 4 siswa:\n\nData ini dipakai untuk soal berikut.",
    );
  });

  it("reads a table written without the outer pipes", () => {
    const lifted = liftMarkdownTable({
      bodyMd: "Nilai | Frekuensi\n--- | ---\n6 | 3\n7 | 5",
      figure: null,
    });
    expect(lifted.figure).toEqual({
      kind: "table",
      headers: ["Nilai", "Frekuensi"],
      rows: [
        ["6", "3"],
        ["7", "5"],
      ],
    });
    expect(lifted.bodyMd).toBe("");
  });

  it("keeps math in a cell as plain characters", () => {
    const lifted = liftMarkdownTable({
      bodyMd: "| Bentuk | Nilai |\n|---|---|\n| $\\frac{1}{2}$ | $0{,}5$ |",
      figure: null,
    });
    expect(lifted.figure).toMatchObject({ rows: [["1/2", "0,5"]] });
  });

  it("leaves the text alone when the stimulus already has a figure", () => {
    const chart = {
      kind: "bar_chart",
      categories: ["A"],
      series: [{ name: "n", values: [1] }],
    } as unknown as FigureSpec;
    const input = { bodyMd: BODY, figure: chart };
    expect(liftMarkdownTable(input)).toBe(input);
  });

  it("leaves the text alone when there is no table", () => {
    const input = { bodyMd: "Harga 3 | 4 buku tulis adalah Rp12.000.", figure: null };
    expect(liftMarkdownTable(input)).toBe(input);
  });

  it("leaves the text alone when the table does not fit a table figure", () => {
    const header = `| ${Array.from({ length: 7 }, (_, i) => `K${String(i)}`).join(" | ")} |`;
    const rule = `|${" --- |".repeat(7)}`;
    const row = `|${" 1 |".repeat(7)}`;
    const input = { bodyMd: [header, rule, row].join("\n"), figure: null };
    expect(liftMarkdownTable(input)).toBe(input);
  });

  it("lifts a table of a dozen rows, as a class list often is", () => {
    const rows = Array.from(
      { length: 12 },
      (_, i) => `| ${String(i + 1)} | ${String((i % 4) + 2)} |`,
    );
    const input = {
      bodyMd: [
        "Data:",
        "| Siswa | Jumlah buah |",
        "|-------|-------------|",
        ...rows,
      ].join("\n"),
      figure: null,
    };
    const out = liftMarkdownTable(input);
    expect(out.bodyMd).toBe("Data:");
    expect(out.figure).toMatchObject({
      kind: "table",
      headers: ["Siswa", "Jumlah buah"],
    });
    expect((out.figure as unknown as { rows: string[][] }).rows).toHaveLength(12);
  });

  it("leaves the text alone when a row has another number of cells", () => {
    const input = { bodyMd: "| A | B |\n|---|---|\n| 1 | 2 | 3 |", figure: null };
    expect(liftMarkdownTable(input)).toBe(input);
  });

  it("lifts only the first table and keeps a second one in the text", () => {
    const second = "| X | Y |\n|---|---|\n| 5 | 6 |";
    const lifted = liftMarkdownTable({
      bodyMd: `| A | B |\n|---|---|\n| 1 | 2 |\n\n${second}`,
      figure: null,
    });
    expect(lifted.figure).toMatchObject({ headers: ["A", "B"] });
    expect(lifted.bodyMd).toBe(second);
  });
});
