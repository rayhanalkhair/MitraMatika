// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";

const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  finalize: vi.fn(),
  cancel: vi.fn(),
  put: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("../actions/start-upload", () => ({ startUploadAction: mocks.start }));
vi.mock("./finalize-request", () => ({ requestFinalize: mocks.finalize }));
vi.mock("../actions/cancel-upload", () => ({ cancelUploadAction: mocks.cancel }));
vi.mock("./put-file", () => ({ putFile: mocks.put }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));

import type { FolderItem } from "../service/library";
import { UploadButton, UploadDialog } from "./UploadDialog";

const PARENT = "22222222-2222-4222-8222-222222222222";
const CHILD = "33333333-3333-4333-8333-333333333333";
const FOLDERS: FolderItem[] = [
  { id: CHILD, name: "Bab 1", parentId: PARENT, materialCount: 0 },
  { id: PARENT, name: "Kelas 8", parentId: null, materialCount: 0 },
];
const pdf = () => new File(["abcd"], "Buku guru.pdf", { type: "application/pdf" });

let sent: (ok: boolean) => void = () => undefined;

beforeEach(() => {
  // jsdom has no matchMedia; this one is a computer.
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.clearAllMocks();
  mocks.start.mockResolvedValue({
    ok: true,
    uploadUrl: "/api/dev/upload?key=x",
    objectKey: "materials/u/m/source.pdf",
    contentType: "application/pdf",
  });
  mocks.put.mockImplementation(
    (_url: string, _file: File, _type: string, onProgress: (p: number) => void) => {
      onProgress(40);
      return new Promise<boolean>((resolve) => {
        sent = resolve;
      });
    },
  );
  mocks.finalize.mockResolvedValue({ ok: true, materialId: "m" });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = (
  over: { folders?: FolderItem[]; folderId?: string; moved?: boolean } = {},
) => (
  <UploadDialog usedBytes={0} folders={over.folders ?? []} folderId={over.folderId}>
    {over.moved ? (
      <div aria-label="Baris filter">
        <UploadButton />
      </div>
    ) : (
      <header>
        <UploadButton />
      </header>
    )}
  </UploadDialog>
);

const dialog = () => screen.queryByRole("dialog", { name: "Unggah materi" });

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Unggah materi" }));
  return screen.findByRole("dialog", { name: "Unggah materi" });
}

describe("UploadDialog", () => {
  it("is only a button until pressed; the rules show before a file is chosen", async () => {
    const user = userEvent.setup();
    renderWithIntl(page({ folders: FOLDERS }));
    expect(dialog()).toBeNull();
    const open = await openDialog(user);
    expect(within(open).getByText(/data pribadi siswa/)).toBeTruthy();
    expect(within(open).getByText(/25 MB dan 300 halaman/)).toBeTruthy();
    expect(within(open).getByRole("meter", { name: "Penyimpanan" })).toBeTruthy();
  });

  it("starts on the folder being viewed and uploads into the one chosen", async () => {
    const user = userEvent.setup();
    renderWithIntl(page({ folders: FOLDERS, folderId: PARENT }));
    const open = await openDialog(user);
    const folder = within(open).getByRole("combobox", { name: "Simpan di folder" });
    expect(folder.textContent).toBe("Kelas 8");
    await chooseOption(folder, "Kelas 8 / Bab 1", user);
    await user.upload(within(open).getByLabelText("Pilih berkas"), pdf());
    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalled();
    });
    sent(true);
    await waitFor(() => {
      expect(mocks.finalize).toHaveBeenCalledWith(
        expect.objectContaining({ folderId: CHILD }),
      );
    });
  });

  it("keeps uploading when closed and shows the progress on the page", async () => {
    const user = userEvent.setup();
    renderWithIntl(page());
    const open = await openDialog(user);
    expect(within(open).queryByRole("combobox")).toBeNull();
    await user.upload(within(open).getByLabelText("Pilih berkas"), pdf());
    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalled();
    });
    await user.click(within(open).getByRole("button", { name: "Tutup" }));
    await waitFor(() => {
      expect(dialog()).toBeNull();
    });
    const line = screen.getByRole("button", { name: "Mengunggah 1 berkas: 40%" });
    expect((mocks.put.mock.calls[0][4] as AbortSignal).aborted).toBe(false);

    await user.click(line);
    expect(await screen.findByRole("dialog", { name: "Unggah materi" })).toBeTruthy();
    await user.keyboard("{Escape}");
    sent(true);
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Mengunggah/ })).toBeNull();
    });
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("keeps uploading when the button moves, as after a filter or the first file", async () => {
    const user = userEvent.setup();
    const view = renderWithIntl(page());
    const open = await openDialog(user);
    await user.upload(within(open).getByLabelText("Pilih berkas"), pdf());
    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalled();
    });
    await user.click(within(open).getByRole("button", { name: "Tutup" }));
    view.rerender(page({ moved: true }));
    expect(screen.getByRole("button", { name: "Mengunggah 1 berkas: 40%" })).toBeTruthy();
    expect((mocks.put.mock.calls[0][4] as AbortSignal).aborted).toBe(false);
  });

  it("says on the page when an upload failed behind the closed pop-up", async () => {
    const user = userEvent.setup();
    renderWithIntl(page());
    const open = await openDialog(user);
    await user.upload(within(open).getByLabelText("Pilih berkas"), pdf());
    await waitFor(() => {
      expect(mocks.put).toHaveBeenCalled();
    });
    await user.click(within(open).getByRole("button", { name: "Tutup" }));
    sent(false);
    expect(
      await screen.findByRole("button", { name: "1 berkas gagal diunggah" }),
    ).toBeTruthy();
  });
});
