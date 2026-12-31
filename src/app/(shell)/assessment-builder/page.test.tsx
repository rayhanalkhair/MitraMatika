// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../messages/id.json";

const assessments = vi.hoisted(() => ({ total: 0 }));

vi.mock("next-intl/server", () => ({
  getTranslations: () =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages })),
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
vi.mock("@/features/templates", () => ({ listTemplates: () => Promise.resolve([]) }));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: (_db: unknown, _id: string, work: (tx: unknown) => unknown) => work({}),
}));
vi.mock("@/features/assessments", async () => ({
  ASSESSMENT_PAGE_SIZE: 10,
  assessmentQuerySchema: (await import("@/features/assessments/schema/list-query"))
    .assessmentQuerySchema,
  listAssessments: () =>
    Promise.resolve({ items: [], total: assessments.total, page: 1, pageCount: 1 }),
}));
vi.mock("@/features/assessments/actions/create-assessment", () => ({
  createAssessmentAction: vi.fn(),
}));
vi.mock("@/features/assessments/actions/update-assessment", () => ({
  updateAssessmentAction: vi.fn(),
}));
vi.mock("@/features/trash/actions/assessment", () => ({
  trashAssessmentAction: vi.fn(),
}));

import PenyusunAsesmenPage from "./page";

beforeEach(() => {
  assessments.total = 3;
});
afterEach(cleanup);

async function renderPage() {
  return renderWithIntl(await PenyusunAsesmenPage({ searchParams: Promise.resolve({}) }));
}

describe("Penyusun Asesmen page", () => {
  it("has Buat asesmen at the end of the filter line, after the view switch", async () => {
    await renderPage();
    const line = screen.getByRole("search");
    const create = within(line).getByRole("button", { name: "Buat asesmen" });
    const list = within(line).getByRole("button", { name: "Daftar" });
    expect(list.compareDocumentPosition(create)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("keeps the button in the header while there is nothing to filter", async () => {
    assessments.total = 0;
    await renderPage();
    expect(screen.queryByRole("search")).toBeNull();
    expect(screen.getByRole("button", { name: "Buat asesmen" })).toBeTruthy();
  });
});
