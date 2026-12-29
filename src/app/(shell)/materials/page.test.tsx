// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../messages/id.json";

const FOLDER = "11111111-1111-4111-8111-111111111111";

vi.mock("next-intl/server", () => ({
  getTranslations: () =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/auth", () => ({
  requireAllowedUser: () => Promise.resolve({ userId: "u1" }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: (_db: unknown, _id: string, work: (tx: unknown) => unknown) => work({}),
}));
vi.mock("@/features/materials", async () => ({
  materialQuerySchema: (await import("@/features/materials/schema/library"))
    .materialQuerySchema,
  MATERIAL_PAGE_SIZE: 20,
  countMaterials: () => Promise.resolve(0),
  listFolders: () =>
    Promise.resolve([{ id: FOLDER, name: "Aljabar", parentId: null, materialCount: 0 }]),
  listMaterials: () =>
    Promise.resolve({ items: [], total: 0, page: 1, pageCount: 1, years: [] }),
  storageUsage: () => Promise.resolve({ usedBytes: 0 }),
  UploadDropzone: () => <p>Unggah di sini</p>,
}));
vi.mock("@/features/materials/actions/folders", () => ({
  createFolderAction: vi.fn(),
  moveFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
}));
vi.mock("@/features/trash/actions/material", () => ({ trashFolderAction: vi.fn() }));

import MateriPage from "./page";

afterEach(cleanup);

function follows(first: Element, second: Element) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

async function renderPage(params: Record<string, string> = {}) {
  return renderWithIntl(await MateriPage({ searchParams: Promise.resolve(params) }));
}

describe("Materi page order", () => {
  it("puts the upload first, the folders folded after it and the trash link last", async () => {
    const { container } = await renderPage();
    const upload = screen.getByText("Unggah di sini");
    const folders = screen.getByRole("heading", { name: "Folder" });
    const list = screen.getByRole("heading", { name: "Materi Anda" });
    expect(follows(upload, folders)).toBe(true);
    expect(follows(folders, list)).toBe(true);
    expect(folders.closest("details")?.open).toBe(false);

    const trash = screen.getByRole("link", { name: "Buka Sampah" });
    const controls = container.querySelectorAll("a, button, summary");
    expect(controls[controls.length - 1]).toBe(trash);
    expect(controls[0].tagName).toBe("SUMMARY");
  });

  it("opens the folders while one is being viewed", async () => {
    await renderPage({ folder: FOLDER });
    const folders = screen.getByRole("heading", { name: "Folder" });
    expect(folders.closest("details")?.open).toBe(true);
  });
});
