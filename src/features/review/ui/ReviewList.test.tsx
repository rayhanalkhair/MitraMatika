// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const hooks = vi.hoisted(() => ({
  useJobStatus: vi.fn(),
  useRequestReview: vi.fn(),
  decide: vi.fn(),
  isPending: vi.fn(),
  errorFor: vi.fn(),
  batchRun: vi.fn(),
}));
vi.mock("@/lib/jobs/client/use-job-status", () => ({
  useJobStatus: hooks.useJobStatus,
}));
vi.mock("./use-request-review", () => ({ useRequestReview: hooks.useRequestReview }));
vi.mock("./use-question-decision", () => ({
  useQuestionDecision: () => ({
    decide: hooks.decide,
    isPending: hooks.isPending,
    errorFor: hooks.errorFor,
    pendingQuestionIds: new Set<string>(),
  }),
  useBatchDecision: () => ({ run: hooks.batchRun, undo: vi.fn(), pending: false }),
}));

vi.mock("./use-bank-approved", () => ({
  useBankApproved: () => ({ save: vi.fn(), pending: false, result: null }),
}));

import { ReviewList } from "./ReviewList";

afterEach(cleanup);
beforeEach(() => {
  hooks.decide.mockReset().mockResolvedValue({ ok: true });
  hooks.isPending.mockReset().mockReturnValue(false);
  hooks.errorFor.mockReset().mockReturnValue(null);
});

const job = (status: string) => ({
  data: {
    kind: "ok",
    job: {
      id: "j",
      type: "generate_batch",
      status,
      progress: null,
      error: null,
      runAfter: "x",
      createdAt: "x",
      updatedAt: "x",
    },
  },
});
const q = (n: number, over: Record<string, unknown> = {}) => ({
  type: "multiple_choice" as const,
  questionId: `q${String(n)}`,
  versionId: `v${String(n)}`,
  versionNo: 1,
  rowVersion: 1,
  decision: "draft",
  override: false,
  banked: false,
  difficulty: "sedang",
  stemMd: `Soal $${String(n)}$`,
  options: ["A", "B", "C", "D"].map((label) => ({ label, textMd: label })),
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "ok",
  steps: ["a", "b"],
  sources: [],
  verification: {
    status: "belum_dapat_diverifikasi",
    checked: false,
    checks: [],
    crossCheck: null,
    regenerated: false,
    regenerationFailed: false,
    ...over,
  },
});
const review = (questions: unknown[], requested = questions.length) => ({
  data: { kind: "ok", review: { requested, curriculum: null, questions } },
  isError: false,
});

describe("ReviewList", () => {
  it("offers regeneration on every card once the job has finished, not while it runs", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2)]));
    const running = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.queryAllByRole("button", { name: "Buat ulang" })).toHaveLength(0);
    running.unmount();

    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getAllByRole("button", { name: "Buat ulang" })).toHaveLength(2);
  });

  it("lets the teacher decide on a finished batch while the next one is being written", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    // Batch 1 of 4 is saved and checked; 15 of the 20 are still to come.
    hooks.useRequestReview.mockReturnValue(
      review(
        [1, 2, 3, 4, 5].map((n) => q(n, { status: "terverifikasi", checked: true })),
        20,
      ),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getByText(/Menampilkan 5 dari 20 soal/)).toBeTruthy();
    expect(screen.getByText(/Soal berikutnya masih ditulis/)).toBeTruthy();
    const approve = screen.getAllByRole("button", { name: "Setujui" });
    expect(approve).toHaveLength(5);
    expect(approve.every((button) => !(button as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(approve[0]);
    expect(hooks.decide).toHaveBeenCalledTimes(1);
  });

  it("does not say more is coming once the job has finished", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2)], 4));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.queryByText(/Soal berikutnya masih ditulis/)).toBeNull();
  });

  it.each([
    [
      { limit: 10 },
      ["Gambar tidak dibuat: batas harian (10) sudah tercapai. Coba lagi besok."],
    ],
    [{ unavailable: true }, ["Gambar tidak tersedia saat ini."]],
    [{ appFull: true }, ["Gambar tidak tersedia hari ini. Coba lagi besok."]],
    [
      { appFull: true, unavailable: true },
      [
        "Gambar tidak tersedia hari ini. Coba lagi besok.",
        "Gambar tidak tersedia saat ini.",
      ],
    ],
    [
      { noScene: true },
      [
        "Gambar tidak dibuat untuk sebagian soal: ceritanya tidak menyebut tempat atau benda yang bisa digambar.",
      ],
    ],
    [
      { decided: true },
      [
        "Gambar tidak dibuat untuk sebagian soal: sudah Anda setujui sebelum gambarnya dibuat.",
      ],
    ],
    [undefined, []],
  ])("says which pictures were skipped (%j)", (pictureSkips, lines) => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    const result = review([q(1)]);
    hooks.useRequestReview.mockReturnValue({
      ...result,
      data: { ...result.data, review: { ...result.data.review, pictureSkips } },
    });
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.queryAllByText(/^Gambar tidak/).map((el) => el.textContent)).toEqual(
      lines,
    );
  });

  it("renders nothing until a question exists", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([]));
    const { container } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(container.textContent).toBe("");
    // The live region is mounted but empty, so the first count is announced when it fills.
    expect(screen.getByRole("status").textContent).toBe("");
  });

  // S-20: after the job succeeds the list takes a few seconds to arrive; fill the gap.
  it("shows three busy skeleton cards while the finished job's list is loading", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue({ data: undefined, isError: false });
    const { container } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).not.toBeNull();
    expect(busy?.querySelectorAll("li")).toHaveLength(3);
    expect(busy?.querySelector('[class*="motion-safe:animate-pulse"]')).not.toBeNull();
    expect(busy?.querySelector(".sr-only")?.textContent).toBe("Memuat soal…");
  });

  it("shows no skeleton while the job is running, once loaded, or on a load error", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue({ data: undefined, isError: false });
    const first = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(first.container.querySelector("[aria-busy]")).toBeNull();
    first.unmount();

    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    const second = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(second.container.querySelector("[aria-busy]")).toBeNull();
    second.unmount();

    hooks.useRequestReview.mockReturnValue({ data: undefined, isError: true });
    const third = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(third.container.querySelector("[aria-busy]")).toBeNull();
    expect(third.container.textContent).toContain("Menyambung kembali");
  });

  it("shows 'Menunggu pemeriksaan' for unchecked questions while the job is deferred and polls slowly", () => {
    hooks.useJobStatus.mockReturnValue(job("deferred"));
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getAllByText("Menunggu pemeriksaan").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sedang diperiksa")).toBeNull();
    expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", "deferred");
  });

  it("passes the job status to the review hook while it runs and treats it as unknown while loading", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([]));
    const { unmount } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", "running");
    unmount();

    hooks.useJobStatus.mockReturnValue({ data: undefined, isPending: true });
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", undefined);
  });

  it("polls slowly when the job query failed without data", () => {
    hooks.useJobStatus.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
    });
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", "unreachable");
    expect(screen.getAllByText("Sedang diperiksa").length).toBeGreaterThan(0);
  });

  it("stops polling without a job and for a signed-out or not-found job answer", () => {
    hooks.useRequestReview.mockReturnValue(review([q(1)]));

    hooks.useJobStatus.mockReturnValue({ data: undefined, isPending: false });
    const first = renderWithIntl(<ReviewList requestId="r" jobId={null} />);
    expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", "stopped");
    // No job means nothing is being checked: the stored status is shown.
    expect(screen.getAllByText("Perlu ditinjau").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sedang diperiksa")).toBeNull();
    first.unmount();

    for (const kind of ["signed-out", "not-found"]) {
      hooks.useJobStatus.mockReturnValue({ data: { kind }, isPending: false });
      const view = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
      expect(hooks.useRequestReview).toHaveBeenLastCalledWith("r", "stopped");
      expect(screen.queryByText("Sedang diperiksa")).toBeNull();
      view.unmount();
    }
  });

  it("updates a checking question to its final status on the next poll", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    const { rerender } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getAllByText("Sedang diperiksa").length).toBeGreaterThan(0);

    hooks.useRequestReview.mockReturnValue(
      review([q(1, { checked: true, status: "terverifikasi", crossCheck: "agree" })]),
    );
    rerender(<ReviewList requestId="r" jobId="j" />);
    expect(screen.queryByText("Sedang diperiksa")).toBeNull();
    // A passed question carries no badge; the standing line covers it.
    expect(screen.queryByText("Terverifikasi otomatis")).toBeNull();
    expect(document.querySelector("article [data-status]")).toBeNull();
  });

  it("shows the heading, the standing line and the count line when fewer questions than requested", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2), q(3)], 5));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getByRole("heading", { name: "Soal untuk ditinjau" })).toBeTruthy();
    expect(
      screen.getByText("Periksa setiap soal sebelum dipakai. AI bisa keliru."),
    ).toBeTruthy();
    expect(screen.getByText("3 dari 5 soal berhasil dibuat.")).toBeTruthy();
    // Without the topic there is no way to ask for the rest.
    expect(screen.queryByRole("link", { name: /soal lagi/ })).toBeNull();
  });

  it("offers Buat n soal lagi for the rest of a finished request, with the topic and count", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2), q(3)], 5));
    renderWithIntl(<ReviewList requestId="r" jobId="j" topicKey="pythagoras" />);
    const link = screen.getByRole("link", { name: "Buat 2 soal lagi" });
    expect(link.getAttribute("href")).toBe("/generate?grade=8&topic=pythagoras&count=2");
  });

  it("asks for the rest in the grade of the request", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2), q(3)], 5));
    renderWithIntl(<ReviewList requestId="r" jobId="j" grade={7} topicKey="bilangan" />);
    const link = screen.getByRole("link", { name: "Buat 2 soal lagi" });
    expect(link.getAttribute("href")).toBe("/generate?grade=7&topic=bilangan&count=2");
  });

  it("puts the curriculum panel after the questions", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    const data = review([q(1)]);
    (data.data.review as { curriculum: unknown }).curriculum = {
      versionCode: "v",
      versionTitle: "Kurikulum Merdeka",
      elementCode: "G",
      elementName: "Geometri",
      topicTitle: "Teorema Pythagoras",
      objectives: [],
    };
    hooks.useRequestReview.mockReturnValue(data);
    const { container } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    const panel = container.querySelector("details")!;
    const list = container.querySelector("ol")!;
    expect(
      list.compareDocumentPosition(panel) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("hides the standing line once dismissed, also on the next visit", () => {
    window.localStorage.clear();
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    const first = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Tutup pesan ini" }));
    expect(screen.queryByText(/AI bisa keliru/)).toBeNull();
    first.unmount();
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.queryByText(/AI bisa keliru/)).toBeNull();
    window.localStorage.clear();
  });

  it("filters to the questions that need review and keeps their numbers", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(
      review([
        q(1, { checked: true, status: "terverifikasi" }),
        q(2, { checked: true, status: "ketidaksesuaian" }),
        q(3, { checked: true, status: "terverifikasi" }),
      ]),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Perlu ditinjau 1" }));
    const headings = screen
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(["Soal 2"]);
  });

  it("offers 'Setujui semua yang lolos' for the passed undecided questions, also while writing", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(
      review(
        [
          q(1, { checked: true, status: "terverifikasi" }),
          q(2, { checked: true, status: "belum_dapat_diverifikasi" }),
          q(3),
        ],
        10,
      ),
    );
    hooks.batchRun.mockResolvedValue({ ok: true, applied: ["q1"], refused: [] });
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Setujui semua yang lolos (1)" }));
    expect(hooks.batchRun).toHaveBeenCalledWith("approve", [
      expect.objectContaining({ questionId: "q1" }),
    ]);
  });

  it("says so when a filter leaves nothing", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(
      review([q(1, { checked: true, status: "terverifikasi" })]),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Perlu ditinjau 0" }));
    expect(screen.getByText("Tidak ada soal yang perlu ditinjau.")).toBeTruthy();
    expect(screen.queryAllByRole("article")).toHaveLength(0);
  });

  it("keeps a card in a filter after the teacher decides it, until the filter changes", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    const questions = [
      q(1, { checked: true, status: "terverifikasi" }),
      q(2, { checked: true, status: "terverifikasi" }),
    ];
    hooks.useRequestReview.mockReturnValue(review(questions));
    const { rerender } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Belum diputuskan 2" }));
    hooks.useRequestReview.mockReturnValue(
      review([{ ...questions[0], decision: "approved" }, questions[1]]),
    );
    rerender(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getByRole("button", { name: "Belum diputuskan 1" })).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Semua 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Belum diputuskan 1" }));
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("says so when every question is decided under 'Belum diputuskan'", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(
      review([
        { ...q(1, { checked: true, status: "terverifikasi" }), decision: "approved" },
      ]),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getByRole("button", { name: "Belum diputuskan 0" }));
    expect(screen.getByText("Semua soal sudah diputuskan.")).toBeTruthy();
  });

  it("shows the list when the job failed but drafts exist", () => {
    hooks.useJobStatus.mockReturnValue(job("failed"));
    hooks.useRequestReview.mockReturnValue(
      review([q(1, { checked: true, status: "ketidaksesuaian" })]),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getAllByText("Bertentangan").length).toBeGreaterThan(0);
  });

  it("does not crash for a finished job without questions, a signed-out or not-found answer", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    for (const data of [
      { kind: "ok", review: { requested: 2, curriculum: null, questions: [] } },
      { kind: "signed-out" },
      { kind: "not-found" },
      undefined,
    ]) {
      hooks.useRequestReview.mockReturnValue({ data, isError: false });
      const { container, unmount } = renderWithIntl(
        <ReviewList requestId="r" jobId="j" />,
      );
      expect(container.querySelectorAll("h2").length).toBe(0);
      unmount();
    }
  });

  it("announces the number of questions once in a polite live region", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2)]));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    const live = screen.getByRole("status");
    expect(live.textContent).toContain("2 soal siap ditinjau");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("keeps the list and says it is reconnecting after a failed poll", () => {
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue({ ...review([q(1)]), isError: true });
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getByText("Menyambung kembali…")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Soal 1" })).toBeTruthy();
  });

  it("decides with the question (versionId and rowVersion included) when Setujui is clicked", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    const first = q(1, { checked: true, status: "terverifikasi", crossCheck: "agree" });
    hooks.useRequestReview.mockReturnValue(
      review([first, q(2, { checked: true, status: "terverifikasi" })]),
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    fireEvent.click(screen.getAllByRole("button", { name: "Setujui" })[0]);
    expect(hooks.decide).toHaveBeenCalledTimes(1);
    expect(hooks.decide.mock.calls[0][0]).toMatchObject({
      questionId: "q1",
      versionId: "v1",
      rowVersion: 1,
    });
    expect(hooks.decide.mock.calls[0][1]).toBe("approve");
  });

  it("shows the optimistic decision from the cached review immediately", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([{ ...q(1), decision: "approved" }]));
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    expect(screen.getByText("Disetujui")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Batalkan keputusan" })).toBeTruthy();
  });

  it("passes the pending flag and the error per question", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2)]));
    hooks.isPending.mockImplementation((id: string) => id === "q1");
    hooks.errorFor.mockImplementation((id: string) =>
      id === "q2" ? "Gagal simpan." : null,
    );
    renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    const [firstReject, secondReject] = screen.getAllByRole("button", { name: "Tolak" });
    expect((firstReject as HTMLButtonElement).disabled).toBe(true);
    expect((secondReject as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole("alert").textContent).toBe("Gagal simpan.");
  });

  describe("save to bank bar", () => {
    it("counts only approved, unbanked questions as ready", () => {
      hooks.useJobStatus.mockReturnValue(job("succeeded"));
      hooks.useRequestReview.mockReturnValue(
        review([
          { ...q(1), decision: "approved" },
          { ...q(2), decision: "approved" },
          { ...q(3), decision: "approved", banked: true },
          { ...q(4), decision: "rejected" },
          q(5),
        ]),
      );
      renderWithIntl(<ReviewList requestId="r" jobId="j" />);
      expect(screen.getByText("2 disetujui · Simpan ke bank")).toBeTruthy();
      expect(
        screen.getByRole("button", { name: /Simpan ke bank/ }).hasAttribute("disabled"),
      ).toBe(false);
    });

    it("shows the bar disabled when nothing is approved", () => {
      hooks.useJobStatus.mockReturnValue(job("succeeded"));
      hooks.useRequestReview.mockReturnValue(review([q(1)]));
      renderWithIntl(<ReviewList requestId="r" jobId="j" />);
      expect(
        screen
          .getByRole("button", { name: "Simpan ke Bank Soal" })
          .hasAttribute("disabled"),
      ).toBe(true);
    });

    it("has no bar without questions", () => {
      hooks.useJobStatus.mockReturnValue(job("running"));
      hooks.useRequestReview.mockReturnValue(review([]));
      renderWithIntl(<ReviewList requestId="r" jobId="j" />);
      expect(screen.queryByRole("button", { name: "Simpan ke Bank Soal" })).toBeNull();
    });
  });

  it("keeps the list and save buttons in one full-width column, the buttons after the list", () => {
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(review([q(1), q(2)]));
    const { container } = renderWithIntl(<ReviewList requestId="r" jobId="j" />);
    const section = container.querySelector("section[aria-labelledby='review-heading']")!;
    expect(section.className).not.toContain("max-w-");
    expect(section.className).not.toContain("pb-28");
    const save = screen.getByRole("button", { name: "Simpan ke Bank Soal" });
    expect(section.lastElementChild?.contains(save)).toBe(true);
    expect(save.closest(".sticky")).toBeNull();
  });

  it("offers the edit page for a question that is not saved, once the job has finished", async () => {
    const user = userEvent.setup();
    hooks.useJobStatus.mockReturnValue(job("succeeded"));
    hooks.useRequestReview.mockReturnValue(
      review([q(1), { ...q(2), decision: "approved", banked: true }]),
    );
    renderWithIntl(<ReviewList requestId="r1" jobId="j" />);
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    expect(
      (await screen.findByRole("menuitem", { name: "Ubah soal" })).getAttribute("href"),
    ).toBe("/question-bank/q1/edit?next=%2Fgenerate%2Fr1");
    // The saved question is one collapsed line: its menu offers no edit here.
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 2" }));
    await screen.findByRole("menuitem", { name: "Detail pemeriksaan" });
    expect(screen.queryByRole("menuitem", { name: "Ubah soal" })).toBeNull();
  });

  it("offers no edit page while the job still runs", async () => {
    const user = userEvent.setup();
    hooks.useJobStatus.mockReturnValue(job("running"));
    hooks.useRequestReview.mockReturnValue(review([q(1)]));
    renderWithIntl(<ReviewList requestId="r1" jobId="j" />);
    await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
    await screen.findByRole("menuitem", { name: "Detail pemeriksaan" });
    expect(screen.queryByRole("menuitem", { name: "Ubah soal" })).toBeNull();
  });
});
