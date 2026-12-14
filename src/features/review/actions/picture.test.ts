import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  requestPicture: vi.fn(),
  removePicture: vi.fn(),
  audit: vi.fn(() => Promise.resolve(true)),
  scheduleRun: vi.fn(),
}));

vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: mocks.authorizeAction,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({ db: true }) }));
vi.mock("@/features/generation/service/illustrate", () => ({
  requestPicture: mocks.requestPicture,
  removePicture: mocks.removePicture,
  questionsAwaitingPicture: vi.fn(),
}));
vi.mock("@/lib/events", () => ({ audit: mocks.audit }));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: mocks.scheduleRun }));

import { logger } from "@/lib/logger";
import { addPictureAction, removePictureAction } from "./picture";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const QUESTION_ID = "22222222-2222-4222-8222-222222222222";
const JOB_ID = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorizeAction.mockResolvedValue({ ok: true, data: { userId: USER_ID } });
  mocks.requestPicture.mockResolvedValue({ ok: true, data: { jobId: JOB_ID } });
  mocks.removePicture.mockResolvedValue({ ok: true, data: { versionId: "v" } });
});

describe("addPictureAction", () => {
  it("queues for the signed-in teacher only, starts the runner and audits ids", async () => {
    expect(
      await addPictureAction({ questionId: QUESTION_ID, ownerId: "someone" }),
    ).toEqual({ ok: true, jobId: JOB_ID });
    expect(mocks.requestPicture).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({ ownerId: USER_ID, questionId: QUESTION_ID }),
    );
    expect(mocks.scheduleRun).toHaveBeenCalledOnce();
    expect(mocks.audit).toHaveBeenCalledWith({
      ownerId: USER_ID,
      action: "question_picture_requested",
      entityType: "question",
      entityId: QUESTION_ID,
    });
  });

  it("passes a refusal on without starting anything", async () => {
    mocks.requestPicture.mockResolvedValue({ ok: false, error: { limit: 10 } });
    expect(await addPictureAction({ questionId: QUESTION_ID })).toEqual({
      ok: false,
      reason: "limit",
      limit: 10,
    });
    expect(mocks.scheduleRun).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("passes a full app-wide cap on without a number", async () => {
    mocks.requestPicture.mockResolvedValue({ ok: false, error: "appLimit" });
    expect(await addPictureAction({ questionId: QUESTION_ID })).toEqual({
      ok: false,
      reason: "appLimit",
    });
  });

  it("refuses a signed-out caller and a malformed id before the database", async () => {
    mocks.authorizeAction.mockResolvedValueOnce({ ok: false, error: "x" });
    expect(await addPictureAction({ questionId: QUESTION_ID })).toEqual({
      ok: false,
      reason: "signed_out",
    });
    expect(await addPictureAction({ questionId: "nope" })).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(mocks.requestPicture).not.toHaveBeenCalled();
  });

  it("answers generic on a failure, logging no message", async () => {
    const error = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mocks.requestPicture.mockRejectedValue(new Error("select secret"));
    expect(await addPictureAction({ questionId: QUESTION_ID })).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(JSON.stringify(error.mock.calls)).not.toContain("secret");
    error.mockRestore();
  });
});

describe("removePictureAction", () => {
  it("removes on the row version the teacher saw, and audits", async () => {
    expect(
      await removePictureAction({ questionId: QUESTION_ID, expectedRowVersion: 3 }),
    ).toEqual({ ok: true });
    expect(mocks.removePicture).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({
        ownerId: USER_ID,
        questionId: QUESTION_ID,
        expectedRowVersion: 3,
      }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "question_picture_removed" }),
    );
  });

  it("passes a refusal on", async () => {
    mocks.removePicture.mockResolvedValue({ ok: false, error: "stale" });
    expect(
      await removePictureAction({ questionId: QUESTION_ID, expectedRowVersion: 3 }),
    ).toEqual({ ok: false, reason: "stale" });
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
