// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";

const mocks = vi.hoisted(() => ({
  addPictureAction: vi.fn(),
  replacePictureAction: vi.fn(),
  removePictureAction: vi.fn(),
  job: vi.fn(),
}));
vi.mock("../actions/picture", () => ({
  addPictureAction: mocks.addPictureAction,
  replacePictureAction: mocks.replacePictureAction,
  removePictureAction: mocks.removePictureAction,
}));
vi.mock("@/lib/jobs/client/use-job-status", () => ({
  useJobStatus: (id: string | null) =>
    id === null ? { data: undefined } : (mocks.job(id) as unknown),
}));

import type { ReviewMcQuestion } from "../service/review";
import { usePictureControl } from "./PictureControl";
import { QuestionCard } from "./QuestionCard";

const question = (over: Partial<ReviewMcQuestion> = {}): ReviewMcQuestion => ({
  type: "multiple_choice",
  questionId: "q1",
  versionId: "v1",
  versionNo: 1,
  rowVersion: 4,
  decision: "draft",
  override: false,
  banked: false,
  difficulty: "sedang",
  stemMd: "Sebuah kebun ada di belakang rumah.",
  options: [{ label: "A", textMd: "1" }],
  correctLabel: "A",
  answerDisplayMd: "1",
  explanationMd: "ok",
  steps: [],
  sources: [],
  pictureOptions: { canDraw: true, pendingJobId: null },
  verification: {
    status: "terverifikasi",
    checked: true,
    checks: [],
    crossCheck: "agree",
    regenerated: false,
    regenerationFailed: false,
  },
  ...over,
});

const PICTURE = { src: "/api/illustrations/v1", alt: "Kebun", width: 480, height: 320 };

const job = (status: string, step?: string, limit = 10) => ({
  data: {
    kind: "ok",
    job: {
      id: "j1",
      type: "illustrate_question",
      status,
      progress: step ? { step, limit } : null,
      error: null,
      runAfter: new Date().toISOString(),
      createdAt: "x",
      updatedAt: "x",
    },
  },
});

const settled = vi.fn();

function Harness({
  value,
  enabled = true,
}: {
  value: ReviewMcQuestion;
  enabled?: boolean;
}) {
  const picture = usePictureControl({ question: value, enabled, onSettled: settled });
  return (
    <QuestionCard
      number={1}
      question={value}
      jobState="finished"
      onDecide={vi.fn()}
      pictureActions={picture.actions}
      pictureStatus={picture.status}
    />
  );
}

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.job.mockReturnValue(job("running"));
  mocks.addPictureAction.mockResolvedValue({ ok: true, jobId: "j1" });
  mocks.replacePictureAction.mockResolvedValue({ ok: true, jobId: "j1" });
  mocks.removePictureAction.mockResolvedValue({ ok: true });
});

const openMenu = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("button", { name: "Lainnya untuk soal 1" }));
  await screen.findAllByRole("menuitem");
};
const items = () => screen.getAllByRole("menuitem").map((item) => item.textContent);

describe("usePictureControl", () => {
  it("offers to add a picture, then says it is being drawn", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question()} />);
    expect(screen.queryByRole("img")).toBeNull();
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan", "Tambah gambar"]);
    await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
    expect(mocks.addPictureAction).toHaveBeenCalledWith({ questionId: "q1" });
    expect(await screen.findByText(/sedang menggambar/i)).toBeDefined();
    // Nothing more to ask for while one is being drawn.
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan"]);
  });

  it("replaces through its own action, never through adding", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question({ illustration: PICTURE })} />);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Ganti gambar" }));
    expect(mocks.replacePictureAction).toHaveBeenCalledWith({ questionId: "q1" });
    expect(mocks.addPictureAction).not.toHaveBeenCalled();
  });

  it("says when the question already has a picture", async () => {
    mocks.addPictureAction.mockResolvedValue({ ok: false, reason: "hasPicture" });
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question()} />);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
    expect(await screen.findByText(/sudah punya gambar/)).toBeDefined();
  });

  it("shows the picture with its words, and offers to replace or remove it", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question({ illustration: PICTURE })} />);
    const image = screen.getByRole("img", { name: "Kebun" });
    expect(image.getAttribute("src")).toBe("/api/illustrations/v1");
    expect(image.getAttribute("width")).toBe("480");
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan", "Ganti gambar", "Hapus gambar"]);
    // A destructive item reads red; the others do not.
    const removeItem = screen.getByRole("menuitem", { name: "Hapus gambar" });
    expect(removeItem.className).toContain("text-destructive");
    // The merge drops the neutral text colour, so red is not left to CSS order.
    expect(removeItem.className).not.toContain("text-foreground");
    expect(
      screen.getByRole("menuitem", { name: "Ganti gambar" }).className,
    ).not.toContain("text-destructive");
    await user.click(screen.getByRole("menuitem", { name: "Hapus gambar" }));
    await waitFor(() => {
      expect(mocks.removePictureAction).toHaveBeenCalledWith({
        questionId: "q1",
        expectedRowVersion: 4,
      });
    });
    await waitFor(() => {
      expect(settled).toHaveBeenCalled();
    });
    expect(screen.getByText("Gambar dihapus.")).toBeDefined();
  });

  it("does not claim to be drawing while a picture is removed", async () => {
    let answer: (value: { ok: true }) => void = vi.fn();
    mocks.removePictureAction.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question({ illustration: PICTURE })} />);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Hapus gambar" }));
    expect(screen.queryByText(/sedang menggambar/i)).toBeNull();
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan"]);
    answer({ ok: true });
    expect(await screen.findByText("Gambar dihapus.")).toBeDefined();
  });

  it("says to approve again when the picture lands on a question approved meanwhile", async () => {
    const user = userEvent.setup();
    const { rerender } = renderWithIntl(<Harness value={question()} />);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
    await screen.findByText(/sedang menggambar/i);
    rerender(<Harness value={question({ decision: "approved" })} />);
    mocks.job.mockReturnValue(job("succeeded", "saved"));
    rerender(<Harness value={question({ illustration: PICTURE })} />);
    expect(await screen.findByText(/setujui lagi/i)).toBeDefined();
  });

  it("still offers to remove a picture when drawing is off", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <Harness value={question({ illustration: PICTURE, pictureOptions: undefined })} />,
    );
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan", "Hapus gambar"]);
  });

  it("offers nothing before the request has finished, or without a story", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question()} enabled={false} />);
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan"]);
    cleanup();
    renderWithIntl(
      <Harness
        value={question({ pictureOptions: { canDraw: false, pendingJobId: null } })}
      />,
    );
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan"]);
  });

  it.each([
    ["unavailable", "Gambar tidak tersedia saat ini."],
    ["limit", /batas harian \(10\) sudah tercapai/],
    ["storage", /penyimpanan penuh/i],
    ["failed", /belum bisa dibuat/i],
    ["skipped", /soal berubah/i],
    ["appLimit", "Gambar tidak tersedia hari ini. Coba lagi besok."],
    ["saved", /gambar ditambahkan/i],
  ])(
    "says how its own job ended (%s) and reads the question again",
    async (step, text) => {
      mocks.job.mockReturnValue(job("succeeded", step));
      const user = userEvent.setup();
      renderWithIntl(<Harness value={question()} />);
      await openMenu(user);
      await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
      expect(await screen.findByText(text)).toBeDefined();
      expect(settled).toHaveBeenCalledOnce();
    },
  );

  it("stays quiet about a job asked for with the request", async () => {
    mocks.job.mockReturnValue(job("succeeded", "unavailable"));
    renderWithIntl(
      <Harness
        value={question({ pictureOptions: { canDraw: true, pendingJobId: "j1" } })}
      />,
    );
    await waitFor(() => {
      expect(settled).toHaveBeenCalledOnce();
    });
    expect(screen.queryByText(/tidak tersedia/i)).toBeNull();
  });

  it.each([
    ["limit", /batas harian \(10\) sudah tercapai/],
    ["unavailable", "Gambar tidak tersedia saat ini."],
    ["generic", /coba lagi/i],
    ["signed_out", /Silakan masuk lagi/],
    ["appLimit", "Gambar tidak tersedia hari ini. Coba lagi besok."],
  ])("explains a refusal (%s)", async (reason, text) => {
    mocks.addPictureAction.mockResolvedValue({ ok: false, reason, limit: 10 });
    const user = userEvent.setup();
    renderWithIntl(<Harness value={question()} />);
    await openMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
    expect(await screen.findByText(text)).toBeDefined();
  });
});

describe("usePictureControl on a question saved to the bank", () => {
  const banked = (over: Partial<ReviewMcQuestion> = {}) =>
    question({ banked: true, decision: "approved", ...over });

  it("offers to add a picture from the collapsed card, and says how it went", async () => {
    mocks.job.mockReturnValue(job("succeeded", "saved"));
    const user = userEvent.setup();
    renderWithIntl(<Harness value={banked()} />);
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan", "Tambah gambar"]);
    await user.click(screen.getByRole("menuitem", { name: "Tambah gambar" }));
    expect(mocks.addPictureAction).toHaveBeenCalledWith({ questionId: "q1" });
    expect(await screen.findByText("Gambar ditambahkan.")).toBeDefined();
  });

  it("offers only removal once there is a picture, never a replacement", async () => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={banked({ illustration: PICTURE })} />);
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan", "Hapus gambar"]);
  });

  it.each([
    ["the daily limit is used up", { canDraw: true, pendingJobId: null, atLimit: true }],
    ["nothing can be drawn", { canDraw: false, pendingJobId: null }],
    ["pictures are off", undefined],
  ] as const)("offers no picture when %s", async (_name, pictureOptions) => {
    const user = userEvent.setup();
    renderWithIntl(<Harness value={banked({ pictureOptions })} />);
    await openMenu(user);
    expect(items()).toEqual(["Detail pemeriksaan"]);
  });
});
