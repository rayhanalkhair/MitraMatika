// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  createFolder: vi.fn(),
  renameFolder: vi.fn(),
  moveFolder: vi.fn(),
  trashFolder: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}));
vi.mock("../actions/folders", () => ({
  createFolderAction: mocks.createFolder,
  renameFolderAction: mocks.renameFolder,
  moveFolderAction: mocks.moveFolder,
}));
vi.mock("@/features/trash/actions/material", () => ({
  trashFolderAction: mocks.trashFolder,
}));

import { materialQuerySchema } from "../schema/library";
import type { FolderItem } from "../service/library";
import { FolderTree } from "./FolderTree";

const PARENT = "22222222-2222-4222-8222-222222222222";
const CHILD = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const FOLDERS: FolderItem[] = [
  { id: CHILD, name: "Bab 1", parentId: PARENT, materialCount: 2 },
  { id: PARENT, name: "Kelas 8", parentId: null, materialCount: 1 },
  { id: OTHER, name: "Ujian", parentId: null, materialCount: 0 },
];

// jsdom has <dialog> but not its modal methods: open it the way a browser does.
beforeAll(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
});
beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

const tree = (params: Record<string, string> = {}) => (
  <FolderTree folders={FOLDERS} query={materialQuerySchema.parse(params)} />
);
const nav = () => screen.getByRole("navigation", { name: "Folder materi" });
const names = () =>
  within(nav())
    .getAllByRole("link")
    .map((link) => link.textContent.replace(/ \d+ materi$/, ""));
const dialog = (name: string) => screen.findByRole("dialog", { name });

async function menu(
  user: ReturnType<typeof userEvent.setup>,
  folder: string,
  item: string,
) {
  await user.click(screen.getByRole("button", { name: `Atur folder ${folder}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

describe("FolderTree", () => {
  it("shows the parent folders only, all closed, and renders a child when opened", async () => {
    const user = userEvent.setup();
    renderWithIntl(tree());
    expect(names()).toEqual(["Semua materi", "Kelas 8", "Ujian"]);
    expect(screen.queryByText("Bab 1")).toBeNull();
    const chevron = screen.getByRole("button", { name: "Buka subfolder Kelas 8" });
    expect(chevron.getAttribute("aria-expanded")).toBe("false");
    // A folder without subfolders has nothing to open.
    expect(screen.queryByRole("button", { name: "Buka subfolder Ujian" })).toBeNull();

    await user.click(chevron);
    expect(names()).toEqual(["Semua materi", "Kelas 8", "Bab 1", "Ujian"]);
    await user.click(screen.getByRole("button", { name: "Tutup subfolder Kelas 8" }));
    expect(screen.queryByText("Bab 1")).toBeNull();
  });

  it("opens the parent of the folder being viewed and keeps it open afterwards", () => {
    const { rerender } = renderWithIntl(tree({ folder: CHILD, q: "a" }));
    const child = within(nav()).getByRole("link", { name: "Bab 1 2 materi" });
    expect(child.getAttribute("aria-current")).toBe("page");
    expect(child.getAttribute("href")).toBe(`/materials?folder=${CHILD}&q=a`);
    expect(
      within(nav()).getByRole("link", { name: "Semua materi" }).getAttribute("href"),
    ).toBe("/materials?q=a");
    rerender(tree());
    expect(within(nav()).getByRole("link", { name: /Bab 1/ })).toBeTruthy();
  });

  it("explains folders behind a help button", async () => {
    const user = userEvent.setup();
    renderWithIntl(tree());
    await user.click(screen.getByRole("button", { name: "Penjelasan: Folder" }));
    expect(await screen.findByText(/seperti map di komputer/)).toBeTruthy();
  });

  it("creates a folder from the head's button, inside the folder being viewed", async () => {
    mocks.createFolder.mockResolvedValue({ ok: true, id: "x" });
    const user = userEvent.setup();
    renderWithIntl(tree({ folder: PARENT }));
    expect(screen.queryByLabelText("Nama folder")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Folder baru" }));
    const modal = await dialog("Folder baru");
    await user.type(within(modal).getByLabelText("Nama folder"), "Semester 2");
    expect(within(modal).getByLabelText("Letak folder").textContent).toBe(
      "Di dalam Kelas 8",
    );
    await user.click(within(modal).getByRole("button", { name: "Buat folder" }));
    expect(mocks.createFolder).toHaveBeenCalledWith({
      name: "Semester 2",
      parentId: PARENT,
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.getByRole("status").textContent).toBe("Folder dibuat.");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("keeps the pop-up and says why when a change is refused or the request fails", async () => {
    const user = userEvent.setup();
    renderWithIntl(tree());
    await user.click(screen.getByRole("button", { name: "Folder baru" }));
    const modal = await dialog("Folder baru");
    await user.type(within(modal).getByLabelText("Nama folder"), "Lagi");
    const submit = within(modal).getByRole<HTMLButtonElement>("button", {
      name: "Buat folder",
    });
    mocks.createFolder.mockResolvedValue({ ok: false, error: "nesting" });
    await user.click(submit);
    expect(within(modal).getByRole("alert").textContent).toMatch(/bersarang satu/);

    mocks.createFolder.mockRejectedValue(new Error("network"));
    await user.click(submit);
    expect(within(modal).getByRole("alert").textContent).toBe(
      "Terjadi kesalahan. Coba lagi.",
    );
    expect(submit.disabled).toBe(false);
  });

  it("renames and moves a folder from its menu", async () => {
    mocks.renameFolder.mockResolvedValue({ ok: true });
    mocks.moveFolder.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderWithIntl(tree());

    await menu(user, "Ujian", "Ganti nama");
    let modal = await dialog("Ganti nama folder");
    const name = within(modal).getByLabelText("Nama baru");
    await user.clear(name);
    await user.type(name, "Ulangan");
    await user.click(within(modal).getByRole("button", { name: "Simpan nama" }));
    expect(mocks.renameFolder).toHaveBeenCalledWith({
      folderId: OTHER,
      name: "Ulangan",
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    // Focus comes back to the menu it was opened from.
    await waitFor(() => {
      expect(document.activeElement?.getAttribute("aria-label")).toBe(
        "Atur folder Ujian",
      );
    });

    await menu(user, "Ujian", "Pindahkan");
    modal = await dialog("Pindahkan folder Ujian");
    await chooseOption(
      within(modal).getByLabelText("Pindahkan ke"),
      "Di dalam Kelas 8",
      user,
    );
    await user.click(within(modal).getByRole("button", { name: "Pindahkan folder" }));
    expect(mocks.moveFolder).toHaveBeenCalledWith({ folderId: OTHER, parentId: PARENT });
  });

  it("moves a folder to the trash after asking, and leaves it if it was open", async () => {
    mocks.trashFolder.mockResolvedValue({ ok: false, reason: "not_empty" });
    const user = userEvent.setup();
    renderWithIntl(tree({ folder: OTHER }));
    await menu(user, "Ujian", "Hapus");
    const modal = await dialog("Pindahkan folder ke Sampah?");
    const confirm = within(modal).getByRole("button", { name: "Pindahkan ke Sampah" });
    await user.click(confirm);
    expect(mocks.trashFolder).toHaveBeenCalledWith({ id: OTHER });
    expect(within(modal).getByRole("alert").textContent).not.toBe("");

    mocks.trashFolder.mockResolvedValue({ ok: true });
    await user.click(confirm);
    expect(mocks.push).toHaveBeenCalledWith("/materials");
  });

  it("opens the folders in a sheet on a phone and closes it on a choice", async () => {
    const user = userEvent.setup();
    renderWithIntl(tree({ folder: CHILD }));
    await user.click(screen.getByRole("button", { name: "Pilih folder: Bab 1" }));
    const sheet = await dialog("Folder");
    const link = within(sheet).getByRole("link", { name: "Ujian 0 materi" });
    link.addEventListener("click", (event) => {
      event.preventDefault();
    });
    await user.click(link);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

describe("FolderTree motion", () => {
  it("unfolds the subfolders, turning the arrow with them", async () => {
    renderWithIntl(tree());
    const chevron = screen.getByRole("button", { name: "Buka subfolder Kelas 8" });
    expect(chevron.querySelector("svg")?.getAttribute("class")).toContain("motion-arrow");
    await userEvent.click(chevron);
    expect(screen.getByText("Bab 1").closest(".motion-collapse")).not.toBeNull();
  });
});
