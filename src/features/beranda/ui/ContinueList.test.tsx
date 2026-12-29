// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import type { PendingItem, RunningItem } from "@/features/beranda/service/dashboard";
import { ContinueList } from "./ContinueList";

afterEach(cleanup);

const pending = (over: Partial<PendingItem> = {}): PendingItem => ({
  requestId: "22222222-2222-4222-8222-222222222222",
  topicTitle: "Teorema Pythagoras",
  quantity: 12,
  createdAt: "2026-12-08T05:00:00.000Z",
  undecided: 3,
  readyToSave: 0,
  total: 12,
  ...over,
});

const running = (over: Partial<RunningItem> = {}): RunningItem => ({
  requestId: "11111111-1111-4111-8111-111111111111",
  topicTitle: "Statistika",
  quantity: 10,
  createdAt: "2026-12-09T05:00:00.000Z",
  jobStatus: "running",
  runAfter: null,
  progress: { done: 6, total: 10, batches: 2 },
  messageKey: null,
  ...over,
});

const rows = () => within(screen.getByRole("list")).getAllByRole("link");

describe("ContinueList", () => {
  it("says nothing is waiting when both lists are empty", () => {
    renderWithIntl(<ContinueList running={[]} pending={[]} />);
    expect(screen.getByText("Tidak ada soal yang menunggu.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("lists running requests first, then those waiting for decisions, each linking to its page", () => {
    renderWithIntl(<ContinueList running={[running()]} pending={[pending()]} />);
    const links = rows();
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/generate/11111111-1111-4111-8111-111111111111",
      "/generate/22222222-2222-4222-8222-222222222222",
    ]);
    expect(links.every((a) => a.className.includes("min-h-11"))).toBe(true);
  });

  it("gives a pending request its date and 'n dari m belum diputuskan'", () => {
    renderWithIntl(<ContinueList running={[]} pending={[pending()]} />);
    const text = rows()[0]?.textContent ?? "";
    expect(text).toContain("Teorema Pythagoras");
    expect(text).toContain("8 Des");
    expect(text).toContain("3 dari 12 belum diputuskan");
  });

  it("says how many are ready to save once nothing is left to decide", () => {
    renderWithIntl(
      <ContinueList running={[]} pending={[pending({ undecided: 0, readyToSave: 5 })]} />,
    );
    const text = rows()[0]?.textContent ?? "";
    expect(text).toContain("5 siap disimpan");
    expect(text).not.toContain("belum diputuskan");
  });

  it("reads a running request as 'sedang dibuat x dari y', a waiting one as 'menunggu kuota'", () => {
    renderWithIntl(
      <ContinueList
        running={[
          running(),
          running({
            requestId: "33333333-3333-4333-8333-333333333333",
            progress: { done: 1, total: 4 },
          }),
          running({
            requestId: "44444444-4444-4444-8444-444444444444",
            jobStatus: "deferred",
            runAfter: "2026-12-09T07:00:00.000Z",
          }),
          running({
            requestId: "55555555-5555-4555-8555-555555555555",
            jobStatus: "queued",
            progress: null,
          }),
        ]}
        pending={[]}
      />,
    );
    const [batched, steps, deferred, queued] = rows().map((a) => a.textContent);
    expect(batched).toContain("sedang dibuat 6 dari 10");
    // Steps of a one-batch request are not questions: no count.
    expect(steps).toContain("sedang dibuat");
    expect(steps).not.toContain("1 dari 4");
    expect(deferred).toContain("menunggu kuota");
    expect(queued).toContain("menunggu giliran");
  });

  it("falls back on the topic and wraps long titles", () => {
    renderWithIntl(
      <ContinueList running={[]} pending={[pending({ topicTitle: null })]} />,
    );
    expect(screen.getByText("Topik tidak diketahui").className).toContain("break-words");
  });
});
