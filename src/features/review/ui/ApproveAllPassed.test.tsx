// @vitest-environment jsdom
import type { ReactNode } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewQuestion } from "@/features/review/service/review";
import { IntlWrapper } from "@/test/intl";
import type { ReviewResult } from "./review-client";

const mocks = vi.hoisted(() => ({ batchAction: vi.fn() }));
vi.mock("@/features/generation/actions/create-request", () => ({
  decideQuestionAction: vi.fn(),
  decideQuestionsAction: mocks.batchAction,
}));

import { ApproveAllPassed } from "./ApproveAllPassed";
import { ReviewToastProvider } from "./ReviewToasts";

const KEY = ["request-review", "r1"];
const q = (
  id: string,
  status: ReviewQuestion["verification"]["status"],
  over: Partial<ReviewQuestion> = {},
): ReviewQuestion =>
  ({
    questionId: id,
    versionId: `v-${id}`,
    rowVersion: 1,
    decision: "draft",
    override: false,
    banked: false,
    verification: {
      status,
      checked: true,
      checks: [],
      crossCheck: null,
      regenerated: false,
      regenerationFailed: false,
    },
    ...over,
  }) as ReviewQuestion;

const questions = [
  q("q1", "terverifikasi"),
  q("q2", "dicek_silang"),
  q("q3", "belum_dapat_diverifikasi"),
  q("q4", "ketidaksesuaian"),
  q("q5", "terverifikasi", { decision: "approved" }),
];

function setup(list: ReviewQuestion[] = questions) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const data: ReviewResult = {
    kind: "ok",
    review: { requested: list.length, curriculum: null, questions: list },
  };
  client.setQueryData(KEY, data);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <IntlWrapper>
      <QueryClientProvider client={client}>
        <ReviewToastProvider>{children}</ReviewToastProvider>
      </QueryClientProvider>
    </IntlWrapper>
  );
  return render(
    <ApproveAllPassed requestId="r1" questions={list} jobState="finished" />,
    {
      wrapper,
    },
  );
}

beforeEach(() => {
  mocks.batchAction.mockReset();
});
afterEach(cleanup);

describe("ApproveAllPassed", () => {
  it("counts only undecided questions whose checks passed", () => {
    setup();
    expect(
      screen.getByRole("button", { name: "Setujui semua yang lolos (2)" }).className,
    ).toMatch(/min-h-11/);
    // "semua" is hidden from sight on a phone only, never from the accessible name.
    expect(screen.getByText("semua").className).toBe("sr-only sm:not-sr-only");
  });

  it("is absent when no undecided question passed", () => {
    const { container } = setup([q("q3", "belum_dapat_diverifikasi")]);
    expect(container.textContent).toBe("");
  });

  it("approves them with one call and offers an undo that resets the same questions", async () => {
    const user = userEvent.setup();
    mocks.batchAction
      .mockResolvedValueOnce({
        ok: true,
        results: ["q1", "q2"].map((questionId) => ({
          questionId,
          ok: true,
          decision: "approved",
          rowVersion: 2,
          override: false,
          versionNo: 1,
        })),
      })
      .mockResolvedValueOnce({
        ok: true,
        results: ["q1", "q2"].map((questionId) => ({
          questionId,
          ok: true,
          decision: "draft",
          rowVersion: 3,
          override: false,
          versionNo: 1,
        })),
      });
    setup();
    await user.click(
      screen.getByRole("button", { name: "Setujui semua yang lolos (2)" }),
    );
    expect(mocks.batchAction).toHaveBeenCalledWith({
      action: "approve",
      items: [
        { questionId: "q1", versionId: "v-q1", rowVersion: 1 },
        { questionId: "q2", versionId: "v-q2", rowVersion: 1 },
      ],
    });
    expect(await screen.findByText("2 soal disetujui")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Batalkan" }));
    await waitFor(() => {
      expect(mocks.batchAction).toHaveBeenCalledTimes(2);
    });
    expect(mocks.batchAction).toHaveBeenLastCalledWith({
      action: "reset",
      items: [
        { questionId: "q1", versionId: "v-q1", rowVersion: 2 },
        { questionId: "q2", versionId: "v-q2", rowVersion: 2 },
      ],
    });
    expect(await screen.findByText("Persetujuan dibatalkan")).toBeTruthy();
  });

  it("says how many changed meanwhile when some were refused", async () => {
    const user = userEvent.setup();
    mocks.batchAction.mockResolvedValue({
      ok: true,
      results: [
        {
          questionId: "q1",
          ok: true,
          decision: "approved",
          rowVersion: 2,
          override: false,
          versionNo: 1,
        },
        { questionId: "q2", ok: false, reason: "conflict" },
      ],
    });
    setup();
    await user.click(
      screen.getByRole("button", { name: "Setujui semua yang lolos (2)" }),
    );
    expect(
      await screen.findByText("1 soal disetujui. 1 soal berubah, tinjau satu per satu."),
    ).toBeTruthy();
  });

  it("says the approval was not saved when the call fails", async () => {
    const user = userEvent.setup();
    mocks.batchAction.mockResolvedValue({ ok: false, reason: "generic" });
    setup();
    await user.click(
      screen.getByRole("button", { name: "Setujui semua yang lolos (2)" }),
    );
    // A high-priority toast is also copied into an assertive live region.
    expect(
      (await screen.findAllByText("Persetujuan belum tersimpan. Coba lagi.")).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Batalkan" })).toBeNull();
  });
});
