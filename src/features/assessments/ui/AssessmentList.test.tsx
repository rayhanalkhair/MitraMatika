// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  trash: vi.fn(),
  refresh: vi.fn(),
  create: vi.fn(() => Promise.resolve({})),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("../actions/create-assessment", () => ({
  createAssessmentAction: mocks.create,
}));
vi.mock("../actions/update-assessment", () => ({ updateAssessmentAction: vi.fn() }));
vi.mock("@/features/trash/actions/assessment", () => ({
  trashAssessmentAction: mocks.trash,
}));
import { assessmentQuerySchema } from "../schema/list-query";
import type { AssessmentListItem } from "../service/assessments";
import { AssessmentFilters } from "./AssessmentFilters";
import { AssessmentList } from "./AssessmentList";
import { CreateAssessment } from "./CreateAssessment";
import { assessmentsHref } from "./list-href";

afterEach(cleanup);

// jsdom has <dialog> but not its modal methods: open and close it the way a browser does.
beforeAll(() => {
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    },
  });
});

const ITEMS: AssessmentListItem[] = [
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    title: "STS ganjil",
    kind: "sts",
    grade: 8,
    status: "approved",
    examDate: null,
    itemCount: 20,
    sectionCount: 2,
    updatedAt: "2026-11-18T03:00:00.000Z",
  },
  {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    title: "Latihan SPLDV",
    kind: "latihan",
    grade: 8,
    status: "draft",
    examDate: null,
    itemCount: 0,
    sectionCount: 1,
    updatedAt: "2026-11-10T03:00:00.000Z",
  },
];

describe("AssessmentList", () => {
  it("lists the assessments in the given order, each a link to its editor with a status chip and counts", () => {
    renderWithIntl(<AssessmentList items={ITEMS} view="card" filtered={false} />);
    const list = screen.getByRole("list", { name: "Daftar asesmen" });
    const rows = within(list).getAllByRole("link");
    expect(rows.map((row) => row.getAttribute("href"))).toEqual([
      `/assessment-builder/${ITEMS[0].id}`,
      `/assessment-builder/${ITEMS[1].id}`,
    ]);
    expect(within(rows[0]).getByText("STS ganjil")).toBeTruthy();
    expect(within(rows[0]).getByText("Disetujui")).toBeTruthy();
    expect(within(rows[0]).getByText("STS")).toBeTruthy();
    expect(within(rows[0]).getByText("20 soal")).toBeTruthy();
    expect(within(rows[0]).getByText("2 bagian")).toBeTruthy();
    expect(within(rows[1]).getByText("Draf")).toBeTruthy();
    expect(within(rows[1]).getByText("Belum ada soal")).toBeTruthy();
    expect(within(rows[1]).getByText("Kelas 8")).toBeTruthy();
  });

  it("offers a move to the trash beside each link (not inside it), behind a confirmation", async () => {
    mocks.trash.mockResolvedValue({ ok: true });
    renderWithIntl(<AssessmentList items={ITEMS} view="card" filtered={false} />);
    const button = screen.getByRole("button", {
      name: "Pindahkan ke Sampah: Latihan SPLDV",
    });
    expect(button.closest("a")).toBeNull();
    expect(button.className).toContain("size-11");
    await userEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Pindahkan asesmen ke Sampah?" });
    expect(mocks.trash).not.toHaveBeenCalled();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Pindahkan ke Sampah" }),
    );
    expect(mocks.trash).toHaveBeenCalledWith({ id: ITEMS[1].id });
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("shows them as a table with one row each in the list view", () => {
    renderWithIntl(<AssessmentList items={ITEMS} view="list" filtered={false} />);
    const table = screen.getByRole("table", { name: "Daftar asesmen" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Judul", "Jenis", "Kelas", "Soal", "Status", "Diubah", "Tindakan"]);
    const row = within(table).getByRole("row", { name: /STS ganjil/ });
    expect(
      within(row).getByRole("link", { name: "STS ganjil" }).getAttribute("href"),
    ).toBe(`/assessment-builder/${ITEMS[0].id}`);
    expect(within(row).getByText("Disetujui")).toBeTruthy();
    expect(within(row).getByText("20 soal")).toBeTruthy();
    expect(
      within(row).getByRole("button", { name: "Pindahkan ke Sampah: STS ganjil" }),
    ).toBeTruthy();
  });

  it("says there are none yet, or that nothing matches the filters", () => {
    const { unmount } = renderWithIntl(
      <AssessmentList items={[]} view="card" filtered={false} />,
    );
    expect(screen.getByText("Belum ada asesmen")).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
    unmount();
    renderWithIntl(<AssessmentList items={[]} view="list" filtered />);
    expect(screen.getByText("Tidak ada asesmen yang cocok")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Atur ulang filter" }).getAttribute("href"),
    ).toBe("/assessment-builder");
  });
});

describe("assessmentsHref", () => {
  it("keeps the filters and goes back to page 1 unless a page is named", () => {
    const query = assessmentQuerySchema.parse({
      q: "uts",
      grade: "7",
      status: "draft",
      page: "3",
    });
    expect(assessmentsHref(query, { page: 2 })).toBe(
      "/assessment-builder?q=uts&grade=7&status=draft&page=2",
    );
    expect(assessmentsHref(query, { status: undefined })).toBe(
      "/assessment-builder?q=uts&grade=7",
    );
    expect(assessmentsHref(assessmentQuerySchema.parse({ kind: "nope" }))).toBe(
      "/assessment-builder",
    );
  });
});

describe("AssessmentFilters", () => {
  it("is a GET form holding the applied filters, with the count and a pill for each", () => {
    renderWithIntl(
      <AssessmentFilters
        query={assessmentQuerySchema.parse({ q: "uts", kind: "sts", grade: "9" })}
        total={12}
        matching={2}
      />,
    );
    const form = screen.getByRole<HTMLFormElement>("search", { name: "Filter asesmen" });
    expect(form.getAttribute("action")).toBe("/assessment-builder");
    expect(Object.fromEntries(new FormData(form))).toEqual({
      q: "uts",
      kind: "sts",
      grade: "9",
      status: "",
    });
    expect(screen.getByText("2 dari 12 asesmen")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hapus filter: STS" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Hapus filter: Kelas 9" })).toBeTruthy();
  });
});

describe("CreateAssessment", () => {
  it("opens the form in a dialog and asks before dropping what was typed", async () => {
    renderWithIntl(<CreateAssessment templates={[]} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Buat asesmen" }));
    const dialog = screen.getByRole("dialog", { name: "Asesmen baru" });
    await userEvent.type(within(dialog).getByLabelText("Judul"), "UTS");
    await userEvent.click(within(dialog).getByRole("button", { name: "Tutup" }));
    expect(within(dialog).getByText("Isian belum disimpan.")).toBeTruthy();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Tutup tanpa menyimpan" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("creates through the existing action", async () => {
    renderWithIntl(<CreateAssessment templates={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Buat asesmen" }));
    const dialog = screen.getByRole("dialog", { name: "Asesmen baru" });
    await userEvent.type(within(dialog).getByLabelText("Judul"), "UTS");
    await userEvent.click(within(dialog).getByRole("button", { name: "Buat asesmen" }));
    expect(mocks.create).toHaveBeenCalled();
  });
});
