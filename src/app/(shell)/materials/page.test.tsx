// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { createTranslator } from "next-intl";
import { renderWithIntl } from "@/test/intl";
import idMessages from "../../../../messages/id.json";

const FOLDER = "11111111-1111-4111-8111-111111111111";

vi.mock("next-intl/server", () => ({
  getTranslations: () =>
    Promise.resolve(createTranslator({ locale: "id", messages: idMessages })),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/features/auth", () => ({
  requireAllowedUser: () => Promise.resolve({ userId: "u1" }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: (_db: unknown, _id: string, work: (tx: unknown) => unknown) => work({}),
}));
const seen = vi.hoisted(() => ({ folder: undefined as string | undefined, total: 0 }));
vi.mock("next/headers", () => ({
  cookies: () => Promise.resolve({ get: () => ({ value: "list" }) }),
}));
vi.mock("@/features/materials", async () => ({
  materialQuerySchema: (await import("@/features/materials/schema/library"))
    .materialQuerySchema,
  MATERIAL_PAGE_SIZE: 10,
  countMaterials: () => Promise.resolve(1),
  listFolders: () =>
    Promise.resolve([{ id: FOLDER, name: "Aljabar", parentId: null, materialCount: 0 }]),
  listMaterials: (_tx: unknown, input: { query: { folder?: string } }) => {
    seen.folder = input.query.folder;
    return Promise.resolve({
      items: [],
      total: seen.total,
      page: 1,
      pageCount: 1,
      years: [],
    });
  },
  storageUsage: () => Promise.resolve({ usedBytes: 0 }),
  UploadDialog: ({ children }: { children: React.ReactNode }) => children,
  UploadButton: () => <button type="button">Unggah materi</button>,
}));
vi.mock("@/features/materials/actions/folders", () => ({
  createFolderAction: vi.fn(),
  moveFolderAction: vi.fn(),
  renameFolderAction: vi.fn(),
}));
vi.mock("@/features/trash/actions/material", () => ({ trashFolderAction: vi.fn() }));

import MateriPage from "./page";

afterEach(() => {
  seen.total = 0;
  cleanup();
});

function follows(first: Element, second: Element) {
  return Boolean(
    first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
}

async function renderPage(params: Record<string, string> = {}) {
  return renderWithIntl(await MateriPage({ searchParams: Promise.resolve(params) }));
}

describe("Materi page order", () => {
  it("puts the upload button first, then the folders, the list and the trash link", async () => {
    const { container } = await renderPage();
    const upload = screen.getByRole("button", { name: "Unggah materi" });
    const folders = screen.getByRole("heading", { name: "Folder" });
    const list = screen.getByRole("heading", { level: 2, name: "Semua materi" });
    expect(follows(upload, folders)).toBe(true);
    expect(follows(folders, list)).toBe(true);

    const trash = screen.getByRole("link", { name: "Buka Sampah" });
    const controls = container.querySelectorAll("a, button, summary");
    expect(controls[controls.length - 1]).toBe(trash);
    expect(controls[0]).toBe(upload);
  });

  it("has the upload button at the end of the filter line once there are materials", async () => {
    seen.total = 3;
    await renderPage();
    const line = screen.getByRole("search");
    const upload = within(line).getByRole("button", { name: "Unggah materi" });
    const list = within(line).getByRole("button", { name: "Daftar" });
    expect(follows(list, upload)).toBe(true);
    expect(screen.getAllByRole("button", { name: "Unggah materi" })).toHaveLength(1);
  });

  it("names the folder being viewed and offers the list views", async () => {
    await renderPage({ folder: FOLDER });
    expect(screen.getByRole("heading", { level: 2, name: "Aljabar" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Daftar" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(seen.folder).toBe(FOLDER);
  });

  it("shows every material for a folder link that leads nowhere", async () => {
    await renderPage({ folder: "99999999-9999-4999-8999-999999999999" });
    expect(screen.getByRole("heading", { level: 2, name: "Semua materi" })).toBeTruthy();
    expect(seen.folder).toBeUndefined();
  });
});
