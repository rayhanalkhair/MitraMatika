// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { historyQuerySchema } from "../schema/history-query";
import type { RecentSession } from "../service/sessions";
import { HistoryFilters } from "./HistoryFilters";
import { HistoryList } from "./HistoryList";
import { historyHref } from "./history-href";

const ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(cleanup);

const items: RecentSession[] = [
  {
    id: ID,
    inputKind: "text",
    status: "solved",
    excerptMd: "Hitung $x^2$",
    createdAt: "2026-11-20T03:00:00.000Z",
    verificationStatus: "terverifikasi",
  },
];

describe("historyHref", () => {
  it("keeps the filters, and goes back to page 1 when one changes", () => {
    const query = historyQuerySchema.parse({ q: "luas", kind: "text", page: "3" });
    expect(historyHref(query, { page: 2 })).toBe(
      "/solve/history?q=luas&kind=text&page=2",
    );
    expect(historyHref(query, { kind: undefined })).toBe("/solve/history?q=luas");
    expect(historyHref(historyQuerySchema.parse({}))).toBe("/solve/history");
  });
});

describe("HistoryList", () => {
  it("shows the sessions as cards", () => {
    renderWithIntl(<HistoryList items={items} view="card" filtered={false} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(`/solve/${ID}`);
    expect(within(link).getByText("Diketik")).toBeTruthy();
    expect(within(link).getByText("Selesai")).toBeTruthy();
    expect(within(link).getByText("20 November 2026")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows them as a table", () => {
    renderWithIntl(<HistoryList items={items} view="list" filtered={false} />);
    const table = screen.getByRole("table", { name: "Riwayat" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((cell) => cell.textContent),
    ).toEqual(["Soal", "Jenis", "Status", "Dikirim"]);
    expect(within(table).getByRole("link").getAttribute("href")).toBe(`/solve/${ID}`);
  });

  it("tells an empty history from filters that match nothing", () => {
    renderWithIntl(<HistoryList items={[]} view="card" filtered={false} />);
    expect(screen.getByText("Belum ada soal yang diselesaikan.")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/solve");
    cleanup();
    renderWithIntl(<HistoryList items={[]} view="card" filtered />);
    expect(screen.getByText("Tidak ada soal yang cocok")).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/solve/history");
  });
});

describe("HistoryFilters", () => {
  it("offers search, status, kind and dates, and a chip for each applied filter", async () => {
    const user = userEvent.setup();
    const query = historyQuerySchema.parse({
      status: "failed",
      from: "2026-11-01",
    });
    const { container } = renderWithIntl(
      <HistoryFilters query={query} total={12} matching={2} />,
    );
    expect(screen.getByRole("searchbox", { name: "Cari soal" })).toBeTruthy();
    expect(screen.getByText("2 dari 12 soal")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Hapus filter: Belum selesai" })
        .getAttribute("href"),
    ).toBe("/solve/history?from=2026-11-01");
    await user.click(screen.getByRole("button", { name: /Filter/ }));
    for (const label of ["Status", "Jenis", "Dari tanggal", "Sampai tanggal"]) {
      expect(screen.getByLabelText(label)).toBeTruthy();
    }
    expect(container.querySelector('input[type="date"]')).toBeNull();
  });
});
