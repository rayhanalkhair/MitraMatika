// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../messages/id.json";

const bank = vi.hoisted(() => ({ total: 0 }));

vi.mock("next-intl/server", () => ({
  getTranslations: (namespace: "bank") =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages, namespace })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => undefined }),
}));
vi.mock("@/features/auth", () => ({
  requireAllowedUser: () => Promise.resolve({ userId: "u1" }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: (_db: unknown, _id: string, work: (tx: unknown) => unknown) => work({}),
}));
vi.mock("@/features/bank", async () => ({
  BANK_PAGE_SIZE: 10,
  bankQuerySchema: (await import("@/features/bank/schema/bank-query")).bankQuerySchema,
  getBankCount: () => Promise.resolve(bank.total),
  getBankList: () =>
    Promise.resolve({
      items: [],
      total: bank.total,
      page: 1,
      pageCount: 1,
      facets: { grades: [], elements: [], topics: [] },
    }),
}));
vi.mock("@/features/trash/actions/trash", () => ({ trashQuestionAction: vi.fn() }));

import BankSoalPage from "./page";

beforeEach(() => {
  bank.total = 3;
});
afterEach(cleanup);

async function renderPage() {
  return renderWithIntl(await BankSoalPage({ searchParams: Promise.resolve({}) }));
}

describe("Bank Soal page", () => {
  it("has Buat soal at the end of the filter line, after the view switch", async () => {
    await renderPage();
    const line = screen.getByRole("search");
    const create = within(line).getByRole("link", { name: "Buat soal" });
    const list = within(line).getByRole("button", { name: "Daftar" });
    expect(create.getAttribute("href")).toBe("/generate");
    expect(list.compareDocumentPosition(create)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("offers it in the empty state while there is no filter line", async () => {
    bank.total = 0;
    await renderPage();
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.getByRole("link", { name: "Buat soal" })).toBeTruthy();
  });
});
