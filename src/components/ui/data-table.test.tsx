// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { DataTable, type DataColumn } from "./data-table";

afterEach(cleanup);

interface Row {
  id: string;
  name: string;
  size: number;
  set?: string;
}
const columns: DataColumn<Row>[] = [
  {
    key: "name",
    header: "Nama",
    primary: true,
    cell: (row) => <a href="#x">{row.name}</a>,
  },
  { key: "size", header: "Ukuran", cell: (row) => row.size },
];
const rows: Row[] = [
  { id: "1", name: "Satu", size: 1, set: "a" },
  { id: "2", name: "Dua", size: 2 },
  { id: "3", name: "Tiga", size: 3, set: "a" },
];
const names = () => screen.getAllByRole("row").map((row) => row.textContent);

describe("DataTable", () => {
  it("is a named table with a header for each column and a row for each item", () => {
    render(
      <DataTable label="Barang" columns={columns} rows={rows} rowKey={(row) => row.id} />,
    );
    const table = screen.getByRole("table", { name: "Barang" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Nama", "Ukuran"]);
    expect(names()).toEqual(["NamaUkuran", "Satu1", "Dua2", "Tiga3"]);
    // The layout changes on a phone, so the roles are spelled out rather than left to the tags.
    expect(table.getAttribute("role")).toBe("table");
    expect(table.querySelector("tbody td")?.getAttribute("role")).toBe("cell");
    for (const part of table.querySelectorAll("thead, tbody")) {
      expect(part.getAttribute("role")).toBe("rowgroup");
    }
  });

  it("adds a named column of actions when the page gives them", () => {
    render(
      <DataTable
        label="Barang"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        actions={{
          header: "Aksi",
          cell: (row) => <button type="button">Hapus {row.name}</button>,
        }}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Aksi" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hapus Dua" })).toBeTruthy();
  });

  it("gathers a group under a labelled row, where its first item stands", () => {
    render(
      <DataTable
        label="Barang"
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        groupOf={(row) => (row.set ? { key: row.set, heading: "Satu paket" } : undefined)}
      />,
    );
    expect(names()).toEqual(["NamaUkuran", "Satu paket", "Satu1", "Tiga3", "Dua2"]);
    const group = screen.getByRole("rowgroup", { name: "Satu paket" });
    expect(within(group).getAllByRole("link")).toHaveLength(2);
  });
});
