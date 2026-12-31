// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  moveMaterial: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("../actions/move-material", () => ({ moveMaterialAction: mocks.moveMaterial }));
vi.mock("@/features/trash/ui/TrashMaterialButton", () => ({
  TrashMaterialButton: ({ title }: { title: string }) => (
    <button type="button">{`Pindahkan ke Sampah: ${title}`}</button>
  ),
}));

import type { MaterialQuery } from "../schema/library";
import type { FolderItem, MaterialListItem } from "../service/library";
import { MaterialDetail } from "./MaterialDetail";
import { MaterialFilters } from "./MaterialFilters";
import { MaterialList } from "./MaterialList";
import { StorageMeter } from "./StorageMeter";

const MB = 1024 * 1024;
const CAP = 300 * MB;
const ID = "11111111-1111-4111-8111-111111111111";
const PARENT = "22222222-2222-4222-8222-222222222222";
const CHILD = "33333333-3333-4333-8333-333333333333";
const FOLDERS: FolderItem[] = [
  { id: CHILD, name: "Bab 1", parentId: PARENT, materialCount: 2 },
  { id: PARENT, name: "Kelas 8", parentId: null, materialCount: 1 },
];

beforeEach(() => {
  vi.clearAllMocks();
  // FilterBar asks how wide the screen is.
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(cleanup);

describe("StorageMeter", () => {
  it("shows used of 300 MB as text and as a labelled meter", () => {
    renderWithIntl(<StorageMeter usedBytes={120 * MB} capBytes={CAP} />);
    expect(screen.getByText("120 MB dari 300 MB terpakai")).toBeTruthy();
    const meter = screen.getByRole("meter", { name: "Penyimpanan" });
    expect(meter.getAttribute("aria-valuenow")).toBe(String(120 * MB));
    expect(meter.getAttribute("aria-valuemax")).toBe(String(CAP));
    expect(meter.getAttribute("aria-valuetext")).toBe("120 MB dari 300 MB terpakai");
    expect(screen.queryByText(/hampir penuh/)).toBeNull();
  });

  it("warns in words when nearly full", () => {
    renderWithIntl(<StorageMeter usedBytes={0.95 * CAP} capBytes={CAP} />);
    expect(screen.getByText(/Penyimpanan hampir penuh/)).toBeTruthy();
  });

  it("shows a teacher above the cap as full without breaking the meter", () => {
    renderWithIntl(<StorageMeter usedBytes={400 * MB} capBytes={CAP} />);
    expect(screen.getByText("400 MB dari 300 MB terpakai")).toBeTruthy();
    const meter = screen.getByRole("meter", { name: "Penyimpanan" });
    expect(meter.getAttribute("aria-valuenow")).toBe(String(CAP));
    expect(screen.getByText(/Penyimpanan hampir penuh/)).toBeTruthy();
  });
});

describe("MaterialList", () => {
  const item: MaterialListItem = {
    id: ID,
    title: "Buku Siswa Kelas 8",
    kind: "pdf",
    status: "needs_review",
    grade: 8,
    academicYear: "2026/2027",
    pageCount: 184,
    sizeBytes: 1000,
    folderId: PARENT,
    folderName: "Kelas 8",
    structureConfirmed: true,
    createdAt: "2026-11-20T01:00:00.000Z",
    matchPage: 12,
  };
  const query: MaterialQuery = { page: 1 };
  const facts = [
    "Perlu ditinjau",
    "Kelas 8",
    "2026/2027",
    "184 halaman",
    "Folder: Kelas 8",
    "Struktur dikonfirmasi",
    "Ditemukan di hal. 12",
  ];
  const trash = `Pindahkan ke Sampah: ${item.title}`;

  it("shows each material as a card with a link, its status in words and its facts", () => {
    renderWithIntl(<MaterialList items={[item]} libraryTotal={1} query={query} />);
    const [row] = within(
      screen.getByRole("list", { name: "Daftar materi" }),
    ).getAllByRole("listitem");
    expect(within(row).getByRole("link", { name: item.title }).getAttribute("href")).toBe(
      `/materials/${ID}`,
    );
    for (const text of facts) expect(row.textContent).toContain(text);
    expect(within(row).getByRole("button", { name: trash })).toBeTruthy();
  });

  it("shows the same facts as a table in the list view", () => {
    renderWithIntl(
      <MaterialList items={[item]} libraryTotal={1} query={query} view="list" />,
    );
    const table = screen.getByRole("table", { name: "Daftar materi" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((header) => header.textContent),
    ).toEqual(["Judul", "Jenis berkas", "Kelas", "Status", "Aksi"]);
    const row = within(table).getAllByRole("row")[1];
    expect(
      within(row)
        .getByRole("link", { name: /Buku Siswa/ })
        .getAttribute("href"),
    ).toBe(`/materials/${ID}`);
    for (const text of facts) expect(row.textContent).toContain(text);
    expect(within(row).getByRole("button", { name: trash })).toBeTruthy();
  });

  it("tells an empty library, an empty folder and a search with no match apart", () => {
    renderWithIntl(<MaterialList items={[]} libraryTotal={0} query={query} />);
    expect(screen.getByText("Belum ada materi.")).toBeTruthy();
    cleanup();
    renderWithIntl(
      <MaterialList items={[]} libraryTotal={4} query={{ page: 1, folder: PARENT }} />,
    );
    expect(screen.getByText("Belum ada materi di folder ini.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    renderWithIntl(
      <MaterialList
        items={[]}
        libraryTotal={4}
        query={{ page: 1, q: "x", folder: PARENT }}
      />,
    );
    expect(screen.getByText("Tidak ada materi yang cocok.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hapus filter" }).getAttribute("href")).toBe(
      `/materials?folder=${PARENT}`,
    );
  });
});

describe("rejected actions", () => {
  it("re-enables the move button and says something went wrong", async () => {
    mocks.moveMaterial.mockRejectedValue(new Error("network"));
    renderWithIntl(
      <MaterialDetail
        detail={{
          id: ID,
          title: "Buku",
          kind: "pdf",
          mime: "application/pdf",
          status: "ready",
          sizeBytes: MB,
          pageCount: 1,
          grade: null,
          academicYear: null,
          folderId: null,
          folderName: null,
          createdAt: "2026-11-20T01:00:00.000Z",
          metadataConfirmedAt: null,
          pages: { total: 1, high: 1, medium: 0, low: 0 },
          flaggedPages: [],
          flagReasons: [],
          pageImageBytes: 0,
        }}
        folders={FOLDERS}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pindahkan" }));
    expect(screen.getByRole("alert").textContent).toBe("Terjadi kesalahan. Coba lagi.");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Pindahkan" }).disabled,
    ).toBe(false);
  });
});

describe("MaterialDetail sizes", () => {
  const small = {
    id: ID,
    title: "Buku-SPLDV-uji",
    kind: "pdf",
    mime: "application/pdf",
    status: "ready",
    sizeBytes: 3 * 1024,
    pageCount: 3,
    grade: null,
    academicYear: null,
    folderId: null,
    folderName: null,
    createdAt: "2026-11-20T01:00:00.000Z",
    metadataConfirmedAt: null,
    pages: { total: 3, high: 3, medium: 0, low: 0 },
    flaggedPages: [],
    flagReasons: [],
    pageImageBytes: 190 * 1024,
  };

  it("writes a 3 KB file in KB, not as 0 MB, and says what else is counted", () => {
    renderWithIntl(<MaterialDetail detail={small} folders={FOLDERS} />);
    expect(screen.getByText("Ukuran berkas")).toBeTruthy();
    expect(screen.getByText("3 KB")).toBeTruthy();
    expect(screen.queryByText(/^0 MB$/)).toBeNull();
    expect(screen.getByText("Gambar halaman")).toBeTruthy();
    expect(screen.getByText("190 KB")).toBeTruthy();
    expect(
      screen.getByText("Berkas dan gambar halaman dihitung dalam penyimpanan Anda."),
    ).toBeTruthy();
  });

  it("shows no page image row when no page picture is stored", () => {
    renderWithIntl(
      <MaterialDetail detail={{ ...small, pageImageBytes: 0 }} folders={FOLDERS} />,
    );
    expect(screen.queryByText("Gambar halaman")).toBeNull();
  });
});

describe("MaterialDetail", () => {
  const detail = {
    id: ID,
    title: "Buku Guru",
    kind: "pdf",
    mime: "application/pdf",
    status: "needs_review",
    sizeBytes: 3 * MB,
    pageCount: 3,
    grade: 8,
    academicYear: "2026/2027",
    folderId: null,
    folderName: null,
    createdAt: "2026-11-20T01:00:00.000Z",
    metadataConfirmedAt: null,
    pages: { total: 3, high: 2, medium: 0, low: 1 },
    flaggedPages: [3],
    flagReasons: ["low_text"],
    pageImageBytes: 0,
  };

  it("labels the folder select by a label of its own, whose text is only the name", () => {
    renderWithIntl(<MaterialDetail detail={detail} folders={FOLDERS} />);
    const select = screen.getByRole("combobox", { name: "Pindahkan ke folder" });
    const label = document.querySelector(`label[for="${select.id}"]`);
    // A label that wraps the select also holds its option texts, and a test that looks the
    // control up by the exact label text (getByLabel in Playwright) then never finds it.
    expect(label?.textContent).toBe("Pindahkan ke folder");
  });

  it("shows the facts and text quality, and moves the material into a folder", async () => {
    mocks.moveMaterial.mockResolvedValue({ ok: true });
    renderWithIntl(<MaterialDetail detail={detail} folders={FOLDERS} />);
    expect(
      screen.getByText("2 halaman jelas, 0 perlu diperiksa, 1 sulit dibaca"),
    ).toBeTruthy();
    expect(screen.getByText("Halaman yang perlu diperiksa: 3")).toBeTruthy();
    expect(screen.getByText("3 MB")).toBeTruthy();
    // The reason is said in words, not left to the page numbers.
    expect(
      screen.getByText("Alasan: Halaman ini hanya berisi sedikit teks"),
    ).toBeTruthy();
    await chooseOption(screen.getByLabelText("Pindahkan ke folder"), "Kelas 8 / Bab 1");
    await userEvent.click(screen.getByRole("button", { name: "Pindahkan" }));
    expect(mocks.moveMaterial).toHaveBeenCalledWith({ materialId: ID, folderId: CHILD });
    expect(screen.getByRole("status").textContent).toBe("Materi dipindahkan.");
  });
});

describe("MaterialFilters", () => {
  const posted = () =>
    Object.fromEntries(new FormData(screen.getByRole<HTMLFormElement>("search")));

  it("keeps the folder and the address's filters, then posts what is chosen", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <MaterialFilters
        query={{ page: 1, grade: 8, folder: PARENT }}
        years={["2026/2027"]}
        matching={2}
        total={9}
      />,
    );
    expect(screen.getByText("2 dari 9 materi")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Hapus filter: Kelas 8" }).getAttribute("href"),
    ).toBe(`/materials?folder=${PARENT}`);
    expect(screen.getByRole("link", { name: "Atur ulang" }).getAttribute("href")).toBe(
      `/materials?folder=${PARENT}`,
    );
    expect(posted()).toEqual({
      folder: PARENT,
      q: "",
      grade: "8",
      year: "",
      status: "",
    });

    await user.click(screen.getByRole("button", { name: /^Filter/ }));
    await chooseOption(screen.getByLabelText("Tahun ajaran"), "2026/2027", user);
    await chooseOption(screen.getByLabelText("Status"), "Siap dipakai", user);
    expect(posted()).toEqual({
      folder: PARENT,
      q: "",
      grade: "8",
      year: "2026/2027",
      status: "ready",
    });
  });

  it("counts the materials when no filter is on", () => {
    renderWithIntl(<MaterialFilters query={{ page: 1 }} years={[]} total={9} />);
    expect(screen.getByText("9 materi")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Atur ulang" })).toBeNull();
  });
});
