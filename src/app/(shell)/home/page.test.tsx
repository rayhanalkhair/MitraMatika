// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import type { Dashboard } from "@/features/beranda";

const state = vi.hoisted<{
  displayName: string | null;
  dashboard: unknown;
  recent: unknown[];
  remaining: number;
}>(() => ({
  displayName: "Siti Rahmawati",
  dashboard: null,
  recent: [],
  remaining: 30,
}));

vi.mock("@/features/auth", () => ({
  requireAllowedUser: () =>
    Promise.resolve({
      userId: "u1",
      email: "siti@example.test",
      displayName: state.displayName,
    }),
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/db/client", () => ({
  runAsUser: (_db: unknown, _id: string, fn: (tx: unknown) => unknown) => fn({}),
}));
vi.mock("@/features/beranda/service/dashboard", () => ({
  getDashboard: () => Promise.resolve(state.dashboard),
}));
vi.mock("@/features/generation", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  dailyQuestionRemainder: () =>
    Promise.resolve({
      limit: 30,
      used: 30 - state.remaining,
      remaining: state.remaining,
    }),
}));
vi.mock("@/features/beranda/service/recent-assessments", () => ({
  getRecentAssessments: () => Promise.resolve(state.recent),
}));

import HomePage from "./page";

const REQUEST = "22222222-2222-4222-8222-222222222222";

function dashboard(over: Partial<Dashboard> = {}): Dashboard {
  return {
    hasActivity: true,
    running: [],
    pending: [],
    ...over,
  };
}

async function renderPage(d: Dashboard) {
  state.dashboard = d;
  return renderWithIntl(await HomePage());
}

beforeEach(() => {
  state.displayName = "Siti Rahmawati";
  state.recent = [];
  state.remaining = 30;
});
afterEach(cleanup);

describe("Home", () => {
  it("greets with the user's first name", async () => {
    await renderPage(dashboard());
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toContain("Siti");
    expect(h1.textContent).not.toContain("Rahmawati");
  });

  it("falls back to a neutral greeting without a name and never shows the email", async () => {
    state.displayName = null;
    const { container } = await renderPage(dashboard());
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1.textContent).toBe("Selamat datang");
    expect(container.textContent).not.toContain("siti@example.test");
  });

  it("shows no summary tiles, only the Lanjutkan list", async () => {
    await renderPage(dashboard());
    expect(screen.queryByRole("list", { name: "Ringkasan" })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Lanjutkan" })).toBeTruthy();
    expect(screen.getByText("Tidak ada soal yang menunggu.")).toBeTruthy();
  });

  it("first-run state lists the three steps with one primary button", async () => {
    await renderPage(dashboard({ hasActivity: false }));
    const links = screen.getAllByRole("link", { name: "Buat soal pertama" });
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute("href")).toBe("/generate");
    expect(screen.queryByRole("link", { name: "Buat soal" })).toBeNull();
    const steps = within(
      screen
        .getByRole("heading", { level: 2, name: "Cara memakai MitraMatika" })
        .closest("section")!,
    ).getAllByRole("listitem");
    expect(steps.map((li) => li.textContent)).toEqual([
      "1Buat soal dari topik atau materi",
      "2Tinjau dan simpan ke bank",
      "3Susun asesmen dan unduh",
    ]);
    // No assessment yet: no empty "Asesmen terbaru" section on the first visit.
    expect(screen.queryByRole("heading", { name: "Asesmen terbaru" })).toBeNull();
  });

  it("returning state shows one primary Buat soal button", async () => {
    await renderPage(dashboard());
    expect(screen.getAllByRole("link", { name: "Buat soal" })).toHaveLength(1);
  });

  it("draft list rows link to /generate/[requestId]", async () => {
    await renderPage(
      dashboard({
        pending: [
          {
            requestId: REQUEST,
            topicTitle: "Pecahan",
            quantity: 5,
            createdAt: "2026-11-08T05:00:00.000Z",
            undecided: 2,
            readyToSave: 0,
            total: 5,
          },
        ],
      }),
    );
    expect(screen.getByRole("heading", { level: 2, name: "Lanjutkan" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Pecahan/ }).getAttribute("href")).toBe(
      `/generate/${REQUEST}`,
    );
  });

  it("says nothing about the AI while all is well", async () => {
    await renderPage(dashboard());
    expect(screen.queryByRole("status")).toBeNull();
    expect(document.body.textContent).not.toContain("Layanan AI siap");
  });

  it("gives the remainder once six or fewer questions are left today", async () => {
    state.remaining = 4;
    await renderPage(dashboard());
    expect(screen.getByRole("status").textContent).toBe("Sisa hari ini: 4 dari 30 soal");
  });

  it("says a request waits for the AI quota", async () => {
    await renderPage(
      dashboard({
        running: [
          {
            requestId: "11111111-1111-4111-8111-111111111111",
            topicTitle: "SPLDV",
            quantity: 5,
            createdAt: "2026-11-08T05:00:00.000Z",
            jobStatus: "deferred",
            runAfter: "2026-11-08T07:00:00.000Z",
            progress: null,
            messageKey: "quota_daily",
          },
        ],
      }),
    );
    expect(screen.getByRole("status").textContent).toBe("Menunggu kuota AI");
  });

  it("has no packages section", async () => {
    const { container } = await renderPage(dashboard());
    expect(container.textContent).not.toMatch(/paket|package/i);
  });

  it("lists the recent assessments with their status, each linking to its editor", async () => {
    state.recent = [
      {
        id: "44444444-4444-4444-8444-444444444444",
        title: "Ulangan Bab 2",
        status: "approved",
        updatedAt: "2026-11-19T05:00:00.000Z",
      },
      {
        id: "55555555-5555-4555-8555-555555555555",
        title: "Latihan Pecahan",
        status: "draft",
        updatedAt: "2026-11-18T05:00:00.000Z",
      },
    ];
    await renderPage(dashboard());
    const section = screen
      .getByRole("heading", { level: 2, name: "Asesmen terbaru" })
      .closest("section");
    if (!section) throw new Error("no section");
    const links = within(section).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/assessment-builder/44444444-4444-4444-8444-444444444444",
      "/assessment-builder/55555555-5555-4555-8555-555555555555",
      "/assessment-builder",
    ]);
    expect(links[0].textContent).toContain("Ulangan Bab 2");
    expect(links[0].textContent).toContain("Disetujui");
    expect(links[1].textContent).toContain("Draf");
    expect(links[2].textContent).toBe("Lihat semua asesmen");
  });

  it("says so when there is no assessment yet", async () => {
    await renderPage(dashboard());
    const section = screen
      .getByRole("heading", { level: 2, name: "Asesmen terbaru" })
      .closest("section");
    expect(section?.textContent).toContain("Belum ada asesmen.");
  });
});
