// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { renderWithIntl } from "@/test/intl";
import { chooseOption } from "@/test/select";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  moveItemAction: vi.fn(() => Promise.resolve({ ok: true })),
  removeItemAction: vi.fn(() => Promise.resolve({ ok: true })),
  updateItemToLatestAction: vi.fn(() => Promise.resolve({ ok: true, changed: true })),
  addItemsAction: vi.fn(() => Promise.resolve({ ok: true, added: 2, skipped: 1 })),
  addSectionAction: vi.fn(() => Promise.resolve({ ok: true, id: "x" })),
  renameSectionAction: vi.fn(() => Promise.resolve({ ok: true })),
  removeSectionAction: vi.fn(() => Promise.resolve({ ok: true })),
  updateAssessmentAction: vi.fn(() => Promise.resolve({})),
  createAssessmentAction: vi.fn(() => Promise.resolve({})),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh, push: mocks.push }),
}));
vi.mock("../actions/edit-items", () => ({
  moveItemAction: mocks.moveItemAction,
  removeItemAction: mocks.removeItemAction,
  updateItemToLatestAction: mocks.updateItemToLatestAction,
  addItemsAction: mocks.addItemsAction,
}));
vi.mock("../actions/edit-sections", () => ({
  addSectionAction: mocks.addSectionAction,
  renameSectionAction: mocks.renameSectionAction,
  removeSectionAction: mocks.removeSectionAction,
}));
vi.mock("../actions/update-assessment", () => ({
  updateAssessmentAction: mocks.updateAssessmentAction,
}));
vi.mock("../actions/scoring", () => ({
  setScoringModeAction: vi.fn(),
  setPointsAction: vi.fn(),
  setShuffleAction: vi.fn(),
}));
vi.mock("../actions/approval", () => ({ approveAction: vi.fn(), reopenAction: vi.fn() }));
vi.mock("@/features/trash/actions/assessment", () => ({
  trashAssessmentAction: vi.fn(),
}));
vi.mock("../actions/create-assessment", () => ({
  createAssessmentAction: mocks.createAssessmentAction,
}));

import { bankQuerySchema } from "@/features/bank";
import type { BankList } from "@/features/bank";
import type { AssessmentEditorView } from "../service/assessments";
import type { EditorItem } from "../service/editor-items";
import { AssessmentEditor } from "./AssessmentEditor";

const S1 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1";
const S2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2";
const ASSESSMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BASE = `/assessment-builder/${ASSESSMENT_ID}`;

function item(n: number, sectionId: string, extra: Partial<EditorItem> = {}): EditorItem {
  return {
    itemId: `eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee${String(n)}`,
    sectionId,
    questionId: `cccccccc-cccc-4ccc-8ccc-ccccccccccc${String(n)}`,
    versionId: `dddddddd-dddd-4ddd-8ddd-ddddddddddd${String(n)}`,
    versionNo: 1,
    points: 0,
    difficulty: "sedang",
    stemMd: `Soal nomor ${String(n)}`,
    options: [],
    correctLabel: "A",
    shortAnswerMd: null,
    state: "ok",
    newerVersionAvailable: false,
    canUpdate: false,
    ...extra,
  };
}

function view(status: "draft" | "approved" = "draft"): AssessmentEditorView {
  return {
    assessment: {
      id: ASSESSMENT_ID,
      title: "Ulangan SPLDV",
      kind: "ulangan_harian",
      grade: 8,
      templateId: null,
      examDate: null,
      durationMinutes: 60,
      instructions: null,
      status,
      rowVersion: 3,
      scoringMode: "equal",
      shuffled: false,
    },
    sections: [
      { id: S1, title: "A. Pilihan ganda", items: [item(1, S1), item(2, S1)] },
      {
        id: S2,
        title: "B. Uraian",
        items: [item(3, S2, { newerVersionAvailable: true, canUpdate: true })],
      },
    ],
  };
}

const LIST: BankList = {
  items: [
    {
      questionId: "11111111-1111-4111-8111-111111111111",
      topicTitle: "SPLDV",
      objectiveCode: "TP-3",
      difficulty: "mudah",
      type: "multiple_choice",
      status: "terverifikasi",
      stemExcerptMd: "Hitung dua tambah dua",
      versionNo: 1,
      bankedAt: "2026-11-01T00:00:00.000Z",
    },
    {
      questionId: "22222222-2222-4222-8222-222222222222",
      topicTitle: "SPLDV",
      objectiveCode: null,
      difficulty: "sulit",
      type: "multiple_choice",
      status: "terverifikasi",
      stemExcerptMd: "Hitung tiga tambah tiga",
      versionNo: 1,
      bankedAt: "2026-11-02T00:00:00.000Z",
    },
  ],
  total: 45,
  page: 2,
  pageCount: 3,
  facets: { grades: [8], elements: [], topics: [{ id: "tt", title: "SPLDV" }] },
};

const APPROVAL = {
  problems: [],
  hash: "a".repeat(64),
  approved: false,
  approvedAt: null,
  stale: false,
};

function editor(props: Partial<Parameters<typeof AssessmentEditor>[0]> = {}) {
  return (
    <AssessmentEditor
      view={view()}
      tab="questions"
      templates={[]}
      generateHref="/generate?returnTo=%2Fassessment-builder"
      picker={null}
      offered={[]}
      approval={APPROVAL}
      {...props}
    />
  );
}
const renderEditor = (props: Partial<Parameters<typeof AssessmentEditor>[0]> = {}) =>
  renderWithIntl(editor(props));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("AssessmentEditor outline", () => {
  it("numbers the questions through the sections and shows the totals and the status", () => {
    renderEditor();
    expect(screen.getByRole("listitem", { name: "Soal 1" })).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "Soal 3" })).toBeTruthy();
    // Each section region is named by its own title.
    expect(screen.getByRole("region", { name: "A. Pilihan ganda" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "B. Uraian" })).toBeTruthy();
    expect(screen.getByText("3 soal dalam 2 bagian")).toBeTruthy();
    expect(screen.getByText("Draf")).toBeTruthy();
  });

  it("reorders from the keyboard, announces it and refreshes", async () => {
    renderEditor();
    screen.getByRole("button", { name: "Turunkan soal 1" }).focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => {
      expect(mocks.moveItemAction).toHaveBeenCalledWith({
        itemId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1",
        toSectionId: S1,
        toIndex: 1,
      });
    });
    await waitFor(() => {
      expect(mocks.refresh).toHaveBeenCalledTimes(1);
    });
    const live = screen
      .getAllByRole("status")
      .find((el) => el.textContent === "Soal 2 dipindahkan.");
    expect(live).toBeTruthy();
  });

  it("shows the reason in an alert when an action is refused", async () => {
    mocks.moveItemAction.mockResolvedValueOnce({
      ok: false,
      reason: "approved",
    } as never);
    renderEditor();
    await userEvent.click(screen.getByRole("button", { name: "Turunkan soal 1" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("sudah disetujui");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("moves a newer-version item to the latest version", async () => {
    renderEditor();
    expect(screen.getAllByText("Ada versi terbaru")).toHaveLength(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Pakai versi terbaru soal 3" }),
    );
    await waitFor(() => {
      expect(mocks.updateItemToLatestAction).toHaveBeenCalledWith({
        itemId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3",
      });
    });
  });

  it("adds a section and renames and removes one", async () => {
    renderEditor();
    await userEvent.type(screen.getByLabelText("Judul bagian baru"), "C. Isian");
    await userEvent.click(screen.getByRole("button", { name: "Tambah bagian" }));
    await waitFor(() => {
      expect(mocks.addSectionAction).toHaveBeenCalledWith({
        assessmentId: ASSESSMENT_ID,
        title: "C. Isian",
      });
    });
    const titles = screen.getAllByRole("textbox", { name: "Judul bagian" });
    // The inputs are disabled while the previous action runs.
    await waitFor(() => {
      expect(titles[1].hasAttribute("disabled")).toBe(false);
    });
    await userEvent.clear(titles[1]);
    await userEvent.type(titles[1], "B. Esai");
    await userEvent.click(screen.getAllByRole("button", { name: "Simpan judul" })[1]);
    await waitFor(() => {
      expect(mocks.renameSectionAction).toHaveBeenCalledWith({
        sectionId: S2,
        title: "B. Esai",
      });
    });
    await userEvent.click(
      screen.getByRole("button", { name: "Hapus bagian: B. Uraian" }),
    );
    await waitFor(() => {
      expect(mocks.removeSectionAction).toHaveBeenCalledWith({ sectionId: S2 });
    });
  });

  it("cannot remove the only section", () => {
    const only = view();
    only.sections = [only.sections[0]];
    renderEditor({ view: only });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: /Hapus bagian/ }).disabled,
    ).toBe(true);
  });

  it("links to /generate with the way back and to the picker of each section", () => {
    renderEditor();
    const link = screen.getByRole("link", { name: "Buat soal baru" });
    expect(link.getAttribute("href")).toBe("/generate?returnTo=%2Fassessment-builder");
    const hrefs = screen
      .getAllByRole("link", { name: "Tambah soal dari Bank Soal" })
      .map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual([`${BASE}?pick=${S1}`, `${BASE}?pick=${S2}`]);
  });
});

const BLOCKERS = {
  ...APPROVAL,
  problems: [
    { code: "trashed" as const, template: true as const },
    {
      code: "trashed" as const,
      itemId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3",
      number: 3,
    },
  ],
};

const tabs = () => screen.getByRole("navigation", { name: "Bagian asesmen" });
const tabLink = (name: RegExp) => within(tabs()).getByRole("link", { name });

describe("AssessmentEditor head and tabs", () => {
  it("puts the way back, the title, the status, the preview and the trash menu on top", async () => {
    const { container } = renderEditor();
    expect(container.querySelector("a, button")?.textContent).toBe("Semua asesmen");
    expect(screen.getByRole("heading", { level: 1, name: "Ulangan SPLDV" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Pratinjau dokumen" })).toBeTruthy();
    const trash = () =>
      screen.queryByRole("button", { name: "Pindahkan ke Sampah: Ulangan SPLDV" });
    expect(trash()).toBeNull();
    const more = screen.getByRole("button", { name: "Tindakan lain" });
    await userEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    expect(trash()).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(trash()).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it("links the four tabs and marks the current one, with a count of what blocks approval", () => {
    renderEditor({ tab: "scoring", approval: BLOCKERS });
    const links = within(tabs()).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      BASE,
      `${BASE}?tab=details`,
      `${BASE}?tab=scoring`,
      `${BASE}?tab=approval`,
    ]);
    expect(tabLink(/^Penilaian/).getAttribute("aria-current")).toBe("page");
    expect(tabLink(/^Persetujuan dan ekspor/).textContent).toBe(
      "Persetujuan dan ekspor 2",
    );
  });

  it("shows only the current tab's part", () => {
    const parts = {
      questions: ["region", "A. Pilihan ganda"],
      details: ["region", "Detail asesmen"],
      scoring: ["region", "Skor dan urutan"],
      approval: ["region", "Persetujuan"],
    } as const;
    for (const tab of ["questions", "details", "scoring", "approval"] as const) {
      renderEditor({ tab, children: <p>Ekspor di sini</p> });
      for (const [other, [role, name]] of Object.entries(parts)) {
        expect(screen.queryByRole(role, { name }) !== null).toBe(other === tab);
      }
      expect(screen.getByText("Ekspor di sini").closest("[hidden]") === null).toBe(
        tab === "approval",
      );
      cleanup();
    }
  });

  it("keeps details that were typed and not saved while another tab is shown", async () => {
    let show: (tab: "questions" | "details") => void = () => undefined;
    function Harness() {
      const [tab, setTab] = useState<"questions" | "details">("details");
      show = setTab;
      return (
        <AssessmentEditor
          view={view()}
          tab={tab}
          templates={[]}
          generateHref="/generate"
          picker={null}
          offered={[]}
          approval={APPROVAL}
        />
      );
    }
    renderWithIntl(<Harness />);
    const title = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Judul" });
    await userEvent.clear(title());
    await userEvent.type(title(), "Belum disimpan");
    act(() => {
      show("questions");
    });
    act(() => {
      show("details");
    });
    expect(title().value).toBe("Belum disimpan");
  });

  it("keeps the time of the way back from Buat Soal in its links", () => {
    const since = "2026-11-19T10:00:00.000Z";
    renderEditor({ since });
    const param = `since=${encodeURIComponent(since)}`;
    expect(tabLink(/^Soal/).getAttribute("href")).toBe(`${BASE}?${param}`);
    expect(tabLink(/^Detail/).getAttribute("href")).toBe(`${BASE}?tab=details&${param}`);
    expect(
      screen
        .getAllByRole("link", { name: "Tambah soal dari Bank Soal" })[0]
        .getAttribute("href"),
    ).toBe(`${BASE}?pick=${S1}&${param}`);
  });
});

describe("AssessmentEditor sections", () => {
  const toggle = () =>
    screen.getByRole("button", { name: "Tampilkan soal di B. Uraian" });

  it("closes and opens a section, saying how many questions it hides", async () => {
    renderEditor();
    expect(toggle().getAttribute("aria-expanded")).toBe("true");
    await userEvent.click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("listitem", { name: "Soal 3" })).toBeNull();
    const section = screen.getByRole("region", { name: "B. Uraian" });
    expect(within(section).getByText("1 soal")).toBeTruthy();
    await userEvent.click(toggle());
    expect(screen.getByRole("listitem", { name: "Soal 3" })).toBeTruthy();
  });

  it("goes from a blocker to its question: its tab, its section opened, focus on it", async () => {
    let show: (tab: "questions" | "approval") => void = () => undefined;
    function Harness() {
      const [tab, setTab] = useState<"questions" | "approval">("questions");
      show = setTab;
      return (
        <AssessmentEditor
          view={view()}
          tab={tab}
          templates={[]}
          generateHref="/generate"
          picker={null}
          offered={[]}
          approval={BLOCKERS}
        />
      );
    }
    renderWithIntl(<Harness />);
    await userEvent.click(toggle());
    act(() => {
      show("approval");
    });
    const link = screen.getByRole("link", { name: "Soal 3 ada di Sampah." });
    expect(link.getAttribute("href")).toBe(
      `${BASE}#item-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3`,
    );
    await userEvent.click(link);
    act(() => {
      show("questions");
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole("listitem", { name: "Soal 3" }),
      );
    });
  });
});

describe("AssessmentEditor when approved", () => {
  const approved = {
    view: view("approved"),
    approval: { ...APPROVAL, approved: true, approvedAt: "2026-11-19T03:00:00.000Z" },
  };

  it("is read-only on the questions tab: no control that edits, and no way to add", () => {
    renderEditor(approved);
    expect(screen.getByText(/sudah disetujui, sehingga tidak dapat diubah/)).toBeTruthy();
    expect(screen.getByText("Disetujui")).toBeTruthy();
    const allowed = /^(Tindakan lain|Tampilkan soal di )/;
    for (const button of screen.getAllByRole<HTMLButtonElement>("button")) {
      const name = button.getAttribute("aria-label") ?? button.textContent;
      if (!allowed.test(name)) expect(button.disabled).toBe(true);
    }
    expect(screen.queryByRole("link", { name: "Buat soal baru" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Tambah soal dari Bank Soal" })).toBeNull();
    expect(screen.queryByLabelText("Judul bagian baru")).toBeNull();
  });

  it("is read-only on the details and scoring tabs, and can be reopened", () => {
    renderEditor({ ...approved, tab: "details" });
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: "Judul" }).disabled,
    ).toBe(true);
    cleanup();
    renderEditor({ ...approved, tab: "scoring" });
    for (const input of screen.getAllByRole<HTMLInputElement>("radio")) {
      expect(input.disabled).toBe(true);
    }
    cleanup();
    renderEditor({ ...approved, tab: "approval" });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Buka kembali" }).disabled,
    ).toBe(false);
  });
});

describe("AssessmentEditor picker", () => {
  const picker = {
    sectionId: S2,
    query: bankQuerySchema.parse({ q: "hitung", page: "2" }),
    list: LIST,
    added: ["22222222-2222-4222-8222-222222222222"],
    pending: [] as string[],
  };

  it("lists the page, marks what is already added and adds only the checked ones to the chosen section", async () => {
    renderEditor({ picker });
    const panel = screen.getByRole("dialog", { name: "Tambah soal ke B. Uraian" });
    const first = within(panel).getByRole<HTMLInputElement>("checkbox", {
      name: "Pilih soal 1",
    });
    const second = within(panel).getByRole<HTMLInputElement>("checkbox", {
      name: "Pilih soal 2",
    });
    expect(second.checked).toBe(true);
    expect(second.disabled).toBe(true);
    expect(within(panel).getByText(/Sudah ada di asesmen/)).toBeTruthy();
    const add = within(panel).getByRole<HTMLButtonElement>("button", {
      name: "Tambahkan soal",
    });
    expect(add.disabled).toBe(true);

    await userEvent.click(first);
    await chooseOption(
      within(panel).getByLabelText("Tambahkan ke bagian"),
      "A. Pilihan ganda",
    );
    await userEvent.click(
      within(panel).getByRole("button", { name: "Tambahkan 1 soal" }),
    );
    await waitFor(() => {
      expect(mocks.addItemsAction).toHaveBeenCalledWith({
        assessmentId: ASSESSMENT_ID,
        sectionId: S1,
        questionIds: ["11111111-1111-4111-8111-111111111111"],
      });
    });
    await waitFor(() => {
      expect(
        screen
          .getAllByRole("status")
          .some(
            (el) => el.textContent === "2 soal ditambahkan, 1 dilewati karena sudah ada.",
          ),
      ).toBe(true);
    });
  });

  it("keeps the bank query in its search, filters and page links", () => {
    renderEditor({ picker });
    const panel = screen.getByRole("dialog", { name: "Tambah soal ke B. Uraian" });
    const search = within(panel).getByRole<HTMLInputElement>("searchbox");
    expect(search.value).toBe("hitung");
    expect(within(panel).getByRole("search").getAttribute("action")).toBe(BASE);
    expect(
      within(panel)
        .getByRole("search")
        .querySelector<HTMLInputElement>("input[name=pick]")?.value,
    ).toBe(S2);
    const prev = within(panel)
      .getByRole("link", { name: "Sebelumnya" })
      .getAttribute("href");
    const next = within(panel)
      .getByRole("link", { name: "Berikutnya" })
      .getAttribute("href");
    expect(prev).toContain("q=hitung");
    expect(prev).toContain(`pick=${S2}`);
    expect(prev).not.toContain("page=");
    expect(next).toContain("page=3");
    expect(within(panel).getByText("Halaman 2 dari 3")).toBeTruthy();
  });

  it("closes back to the editor and puts focus on the section's add link", async () => {
    let swap: () => void = () => undefined;
    function Harness() {
      const [open, setOpen] = useState(true);
      swap = () => {
        setOpen(false);
      };
      return (
        <AssessmentEditor
          view={view()}
          tab="questions"
          templates={[]}
          generateHref="/generate"
          picker={open ? picker : null}
          offered={[]}
          approval={APPROVAL}
        />
      );
    }
    mocks.push.mockImplementationOnce(() => {
      act(() => {
        swap();
      });
    });
    renderWithIntl(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: "Tutup" }));
    expect(mocks.push).toHaveBeenCalledWith(BASE, { scroll: false });
    await waitFor(() => {
      expect(document.activeElement?.id).toBe(`add-to-${S2}`);
    });
  });

  it("posts the filters chosen in its dropdowns with the search", async () => {
    renderEditor({ picker });
    const panel = screen.getByRole("dialog", { name: "Tambah soal ke B. Uraian" });
    await chooseOption(within(panel).getByLabelText("Topik"), "SPLDV");
    await chooseOption(within(panel).getByLabelText("Tingkat kesulitan"), "Sulit");

    const form = within(panel).getByRole<HTMLFormElement>("search");

    expect(Object.fromEntries(new FormData(form))).toEqual({
      pick: S2,
      q: "hitung",
      grade: "",
      topicId: "tt",
      difficulty: "sulit",
    });
  });

  it("says so when nothing matches or the bank is empty", () => {
    const { unmount } = renderEditor({
      picker: {
        ...picker,
        list: { ...LIST, items: [], total: 0, page: 1, pageCount: 1 },
      },
    });
    expect(
      screen.getByText("Tidak ada soal yang cocok dengan pencarian ini."),
    ).toBeTruthy();
    unmount();
    renderEditor({
      picker: {
        ...picker,
        list: {
          ...LIST,
          items: [],
          total: 0,
          page: 1,
          pageCount: 1,
          facets: { grades: [], elements: [], topics: [] },
        },
      },
    });
    expect(screen.getByText(/Bank Soal masih kosong/)).toBeTruthy();
  });
});

describe("AssessmentEditor offer after /generate", () => {
  const offered = [
    {
      questionId: "11111111-1111-4111-8111-111111111111",
      stemExcerptMd: "Soal baru satu",
      difficulty: "mudah" as const,
    },
    {
      questionId: "22222222-2222-4222-8222-222222222222",
      stemExcerptMd: "Soal baru dua",
      difficulty: "sedang" as const,
    },
  ];

  it("offers the newly banked questions, all checked, and adds them to the first section", async () => {
    renderEditor({ offered });
    const panel = screen.getByRole("region", { name: "Soal baru di Bank Soal" });
    expect(within(panel).getByText(/2 soal baru tersimpan/)).toBeTruthy();
    for (const box of within(panel).getAllByRole<HTMLInputElement>("checkbox")) {
      expect(box.checked).toBe(true);
    }
    await userEvent.click(
      within(panel).getByRole("button", { name: "Tambahkan 2 soal" }),
    );
    await waitFor(() => {
      expect(mocks.addItemsAction).toHaveBeenCalledWith({
        assessmentId: ASSESSMENT_ID,
        sectionId: S1,
        questionIds: offered.map((o) => o.questionId),
      });
    });
  });

  it("is not shown when empty, nor for an approved assessment", () => {
    renderEditor();
    expect(screen.queryByRole("region", { name: "Soal baru di Bank Soal" })).toBeNull();
    cleanup();
    renderEditor({ offered, view: view("approved") });
    expect(screen.queryByRole("region", { name: "Soal baru di Bank Soal" })).toBeNull();
  });
});

// A harness whose refresh() swaps the view, like router.refresh() re-rendering the server page.
function renderLive(
  next: (current: AssessmentEditorView) => AssessmentEditorView,
  props: Partial<Parameters<typeof AssessmentEditor>[0]> = {},
) {
  let swap: (() => void) | null = null;
  function Harness() {
    const [current, setCurrent] = useState(view());
    swap = () => {
      setCurrent((old) => next(old));
    };
    return (
      <AssessmentEditor
        view={current}
        tab="questions"
        templates={[]}
        generateHref="/generate"
        picker={null}
        offered={[]}
        approval={APPROVAL}
        {...props}
      />
    );
  }
  mocks.refresh.mockImplementation(() => {
    act(() => {
      swap?.();
    });
  });
  return renderWithIntl(<Harness />);
}

const ID1 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
const ID2 = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";

describe("AssessmentEditor keeps the keyboard where it was", () => {
  it("after a move that disables the pressed button, focus goes to the item's other arrow", async () => {
    renderLive((old) => {
      const [first, second] = old.sections[0].items;
      return {
        ...old,
        sections: [{ ...old.sections[0], items: [second, first] }, old.sections[1]],
      };
    });
    screen.getByRole("button", { name: "Turunkan soal 1" }).focus();
    await userEvent.keyboard("{Enter}");
    // Question 1 is now second and last: its down arrow is disabled, so its up arrow takes focus.
    await waitFor(() => {
      expect(document.activeElement?.id).toBe(`item-${ID1}-up`);
    });
  });

  it("after removing an item, focus goes to its section's title", async () => {
    renderLive((old) => ({
      ...old,
      sections: [
        {
          ...old.sections[0],
          items: old.sections[0].items.filter((i) => i.itemId !== ID2),
        },
        old.sections[1],
      ],
    }));
    await userEvent.click(screen.getByRole("button", { name: "Keluarkan soal 2" }));
    await waitFor(() => {
      expect(document.activeElement?.id).toBe(`section-${S1}-title`);
    });
  });

  it("after adding a section, focus goes to the new section's title", async () => {
    mocks.addSectionAction.mockResolvedValueOnce({ ok: true, id: "new-section" });
    renderLive((old) => ({
      ...old,
      sections: [...old.sections, { id: "new-section", title: "C. Isian", items: [] }],
    }));
    await userEvent.type(screen.getByLabelText("Judul bagian baru"), "C. Isian");
    await userEvent.click(screen.getByRole("button", { name: "Tambah bagian" }));
    await waitFor(() => {
      expect(document.activeElement?.id).toBe("section-new-section-title");
    });
  });

  it("after removing a section, focus goes to the outline heading", async () => {
    renderLive((old) => ({ ...old, sections: [old.sections[0]] }));
    await userEvent.click(
      screen.getByRole("button", { name: "Hapus bagian: B. Uraian" }),
    );
    await waitFor(() => {
      expect(document.activeElement?.id).toBe("editor-outline");
    });
  });
});

describe("AssessmentEditor keeps what was typed when an add is refused", () => {
  it("keeps the new section's title", async () => {
    mocks.addSectionAction.mockResolvedValueOnce({
      ok: false,
      reason: "tooMany",
    } as never);
    renderEditor();
    await userEvent.type(screen.getByLabelText("Judul bagian baru"), "C. Isian");
    await userEvent.click(screen.getByRole("button", { name: "Tambah bagian" }));
    expect((await screen.findByRole("alert")).textContent).toContain("batas");
    expect(screen.getByLabelText<HTMLInputElement>("Judul bagian baru").value).toBe(
      "C. Isian",
    );
  });

  it("keeps the checked questions and names the refused one", async () => {
    mocks.addItemsAction.mockResolvedValueOnce({
      ok: false,
      reason: "pendingCheck",
      questionId: "11111111-1111-4111-8111-111111111111",
    } as never);
    renderEditor({
      picker: {
        sectionId: S2,
        query: bankQuerySchema.parse({}),
        list: LIST,
        added: [],
        pending: [],
      },
    });
    const panel = screen.getByRole("dialog", { name: "Tambah soal ke B. Uraian" });
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Pilih soal 1" }));
    await userEvent.click(
      within(panel).getByRole("button", { name: "Tambahkan 1 soal" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Versi baru soal 1 masih menunggu pemeriksaan, jadi tidak ada yang ditambahkan.",
    );
    expect(
      within(panel).getByRole<HTMLInputElement>("checkbox", { name: "Pilih soal 1" })
        .checked,
    ).toBe(true);
  });

  it("shows a question with a pending new version disabled, with its own reason", () => {
    renderEditor({
      picker: {
        sectionId: S2,
        query: bankQuerySchema.parse({}),
        list: LIST,
        added: [],
        pending: ["22222222-2222-4222-8222-222222222222"],
      },
    });
    const panel = screen.getByRole("dialog", { name: "Tambah soal ke B. Uraian" });
    const second = within(panel).getByRole<HTMLInputElement>("checkbox", {
      name: "Pilih soal 2",
    });
    expect(second.disabled).toBe(true);
    expect(within(panel).getByText(/Versi baru menunggu pemeriksaan/)).toBeTruthy();
    expect(
      within(panel).getByRole<HTMLInputElement>("checkbox", { name: "Pilih soal 1" })
        .disabled,
    ).toBe(false);
  });
});

describe("AssessmentEditor with a stimulus set", () => {
  const stimulus = { id: "s1", bodyMd: "Tarif parkir Rp2.000.", figure: null };
  const withSet = (): AssessmentEditorView => ({
    ...view(),
    sections: [
      {
        id: S1,
        title: "A. Pilihan ganda",
        items: [item(1, S1, { stimulus }), item(2, S1, { stimulus }), item(3, S1)],
      },
    ],
  });
  const button = (name: string) =>
    screen.getByRole<HTMLButtonElement>("button", { name });

  it("shows the stimulus once, above the questions of the set", () => {
    renderEditor({ view: withSet() });
    const set = screen.getByRole("group", { name: "Stimulus" });
    expect(screen.getAllByText("Tarif parkir Rp2.000.")).toHaveLength(1);
    expect(set.parentElement?.textContent).toContain("Soal nomor 2");
    expect(set.parentElement?.textContent).not.toContain("Soal nomor 3");
  });

  it("moves the set as one block", async () => {
    renderEditor({ view: withSet() });
    // The set is first: nothing of it goes up, and both its questions go down with it.
    expect(button("Naikkan soal 1").disabled).toBe(true);
    expect(button("Naikkan soal 2").disabled).toBe(true);
    expect(button("Turunkan soal 2").disabled).toBe(false);
    await userEvent.click(button("Turunkan soal 2"));
    await waitFor(() => {
      expect(
        screen
          .getAllByRole("status")
          .some((el) => el.textContent === "Soal berstimulus dipindahkan."),
      ).toBe(true);
    });
  });
});

describe("AssessmentEditor unsaved input", () => {
  const manual = (): AssessmentEditorView => {
    const base = view();
    return { ...base, assessment: { ...base.assessment, scoringMode: "manual" } };
  };
  const tabLink = (name: RegExp) =>
    within(screen.getByRole("navigation", { name: "Bagian asesmen" })).getByRole("link", {
      name,
    });
  const marked = () =>
    within(screen.getByRole("navigation", { name: "Bagian asesmen" }))
      .queryAllByRole("link", { name: /belum disimpan/ })
      .map((link) => link.getAttribute("href"));
  const warnings = () =>
    screen.queryAllByText(/Ada perubahan yang belum disimpan di tab/, {
      selector: "span",
    });

  it("marks nothing before anything is typed", () => {
    renderEditor({ view: manual(), tab: "approval" });
    expect(marked()).toEqual([]);
    expect(warnings()).toEqual([]);
  });

  it("marks the details tab and says so before approving, without blocking it", async () => {
    const page = renderEditor({ tab: "details" });
    const title = screen.getByLabelText<HTMLInputElement>("Judul");
    await userEvent.type(title, " revisi");
    expect(marked()).toEqual([`${BASE}?tab=details`]);
    expect(tabLink(/^Detail/).textContent).toContain("belum disimpan");

    page.rerender(editor({ tab: "approval" }));
    const [warning] = warnings();
    expect(
      within(warning).getByRole("link", { name: "Detail" }).getAttribute("href"),
    ).toBe(`${BASE}?tab=details#editor-details`);
    const approve = screen.getByRole<HTMLButtonElement>("button", { name: /Setujui/ });
    expect(approve.disabled).toBe(false);
    expect(
      warning.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    page.rerender(editor({ tab: "details" }));
    await userEvent.clear(title);
    await userEvent.type(title, "Ulangan SPLDV");
    expect(marked()).toEqual([]);
    expect(warnings()).toEqual([]);
  });

  it("marks the scoring tab while the points differ from the stored ones", async () => {
    renderEditor({ view: manual(), tab: "scoring" });
    const points = screen.getByLabelText("Skor soal 1");
    await userEvent.clear(points);
    await userEvent.type(points, "5");
    expect(marked()).toEqual([`${BASE}?tab=scoring`]);
    await userEvent.clear(points);
    // The same number in another notation is not a change.
    await userEvent.type(points, "0,0");
    expect(marked()).toEqual([]);
  });

  it("marks the questions tab for a section title that is not saved", async () => {
    renderEditor();
    await userEvent.type(screen.getAllByLabelText("Judul bagian")[0], " baru");
    expect(marked()).toEqual([BASE]);
    await userEvent.type(screen.getByLabelText("Judul bagian baru"), "C");
    expect(marked()).toEqual([BASE]);
  });
});

describe("AssessmentEditor section motion", () => {
  it("folds a section, turning one arrow instead of swapping two", async () => {
    renderEditor();
    const toggle = screen.getByRole("button", { name: "Tampilkan soal di B. Uraian" });
    const arrow = () => toggle.querySelector("svg")!.getAttribute("class")!;
    expect(arrow()).toContain("motion-arrow");
    expect(arrow()).toContain("rotate-90");
    expect(
      screen.getByRole("listitem", { name: "Soal 3" }).closest(".motion-collapse"),
    ).not.toBeNull();
    await userEvent.click(toggle);
    expect(arrow()).not.toContain("rotate-90");
  });
});
