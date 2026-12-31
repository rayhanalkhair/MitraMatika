import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  recheckOwnQuestion: vi.fn(),
  scheduleRun: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: mocks.authorizeAction,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({ db: true }) }));
vi.mock("../service/own-check", () => ({
  recheckOwnQuestion: mocks.recheckOwnQuestion,
}));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: mocks.scheduleRun }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { recheckOwnQuestionAction } from "./recheck-own-question";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const questionId = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorizeAction.mockResolvedValue({ ok: true, data: { userId: USER_ID } });
  mocks.recheckOwnQuestion.mockResolvedValue("queued");
});

describe("recheckOwnQuestionAction", () => {
  it("queues as the signed-in owner and starts the runner", async () => {
    expect(await recheckOwnQuestionAction({ questionId, ownerId: "other" })).toEqual({
      ok: true,
      queued: "queued",
    });
    expect(mocks.recheckOwnQuestion).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({ ownerId: USER_ID, questionId }),
    );
    expect(mocks.scheduleRun).toHaveBeenCalled();
  });

  it("starts nothing at the cap", async () => {
    mocks.recheckOwnQuestion.mockResolvedValue("cap");
    expect(await recheckOwnQuestionAction({ questionId })).toEqual({
      ok: true,
      queued: "cap",
    });
    expect(mocks.scheduleRun).not.toHaveBeenCalled();
  });

  it("refuses a visitor and a malformed request before the database", async () => {
    mocks.authorizeAction.mockResolvedValueOnce({ ok: false });
    expect(await recheckOwnQuestionAction({ questionId })).toEqual({
      ok: false,
      reason: "signed_out",
    });
    expect(await recheckOwnQuestionAction({ questionId: "x" })).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(mocks.recheckOwnQuestion).not.toHaveBeenCalled();
  });
});
