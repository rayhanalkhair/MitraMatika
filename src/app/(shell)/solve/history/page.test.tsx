// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../../messages/id.json";

vi.mock("next-intl/server", () => ({
  getTranslations: (namespace: "solve") =>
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
vi.mock("@/features/solver", async () => ({
  HISTORY_PAGE_SIZE: 10,
  historyQuerySchema: (await import("@/features/solver/schema/history-query"))
    .historyQuerySchema,
  getSessionHistory: () =>
    Promise.resolve({ items: [], total: 3, page: 1, pageCount: 1 }),
}));

import SolveHistoryPage from "./page";

afterEach(cleanup);

describe("Riwayat page", () => {
  it("has Soal baru at the end of the filter line, after the view switch", async () => {
    renderWithIntl(await SolveHistoryPage({ searchParams: Promise.resolve({}) }));
    const line = screen.getByRole("search");
    const create = within(line).getByRole("link", { name: "Soal baru" });
    const list = within(line).getByRole("button", { name: "Daftar" });
    expect(create.getAttribute("href")).toBe("/solve");
    expect(list.compareDocumentPosition(create)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});
