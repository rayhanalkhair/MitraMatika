import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  createOwnQuestion: vi.fn(),
  audit: vi.fn(() => Promise.resolve(true)),
  revalidatePath: vi.fn(),
  scheduleRun: vi.fn(),
}));

vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: mocks.authorizeAction,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({ db: true }) }));
vi.mock("../service/create-own-question", () => ({
  createOwnQuestion: mocks.createOwnQuestion,
}));
vi.mock("@/lib/events", () => ({ audit: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/jobs/trigger", () => ({ scheduleRun: mocks.scheduleRun }));

import { logger } from "@/lib/logger";
import { createOwnQuestionAction } from "./create-own-question";

const USER = {
  status: "allowed" as const,
  userId: "11111111-1111-4111-8111-111111111111",
  email: "t@example.test",
  displayName: null,
};
const QUESTION_ID = "22222222-2222-4222-8222-222222222222";
const TOPIC_ID = "33333333-3333-4333-8333-333333333333";
// What the form sends: the steps as rows, the level as the select holds it.
const content = {
  stemMd: "Hitung $1 + 1$.",
  options: [
    { label: "A", textMd: "1" },
    { label: "B", textMd: "2" },
    { label: "C", textMd: "3" },
    { label: "D", textMd: "4" },
  ],
  correctLabel: "B",
  answerDisplayMd: "2",
  explanationMd: "  ",
  steps: [{ textMd: "" }, { textMd: "Jumlahkan." }],
  level: "",
};
const raw = {
  questionId: QUESTION_ID,
  grade: 8,
  topicId: TOPIC_ID,
  difficulty: "mudah",
  content,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorizeAction.mockResolvedValue({ ok: true, data: USER });
  mocks.createOwnQuestion.mockResolvedValue({
    ok: true,
    data: {
      questionId: QUESTION_ID,
      versionId: "v1",
      status: "belum_dapat_diverifikasi",
    },
  });
});

describe("createOwnQuestionAction", () => {
  it("hands the new question to the check and starts the runner", async () => {
    await createOwnQuestionAction(raw);
    expect(mocks.createOwnQuestion).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({ afterSave: expect.any(Function) as unknown }),
    );
    expect(mocks.scheduleRun).toHaveBeenCalled();
  });

  it("records nothing again for a repeated request", async () => {
    mocks.createOwnQuestion.mockResolvedValue({
      ok: true,
      data: { questionId: "q", versionId: "v", status: "terverifikasi", repeated: true },
    });
    expect(await createOwnQuestionAction(raw)).toEqual({
      ok: true,
      questionId: "q",
    });
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.scheduleRun).not.toHaveBeenCalled();
  });

  it("answers signed_out without touching the database when nobody is signed in", async () => {
    mocks.authorizeAction.mockResolvedValue({ ok: false, error: "unauthenticated" });
    expect(await createOwnQuestionAction(raw)).toEqual({
      ok: false,
      reason: "signed_out",
    });
    expect(mocks.createOwnQuestion).not.toHaveBeenCalled();
  });

  it("saves as the signed-in teacher, with an empty Pembahasan and blank steps dropped", async () => {
    const result = await createOwnQuestionAction({ ...raw, ownerId: "someone-else" });
    expect(result).toEqual({ ok: true, questionId: QUESTION_ID });
    expect(mocks.createOwnQuestion).toHaveBeenCalledWith(
      { db: true },
      expect.objectContaining({
        ownerId: USER.userId,
        questionId: QUESTION_ID,
        grade: 8,
        topicId: TOPIC_ID,
        difficulty: "mudah",
        content: expect.objectContaining({
          explanationMd: "",
          steps: ["Jumlahkan."],
          level: null,
        }) as unknown,
      }),
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerId: USER.userId,
        action: "question_created",
        entityId: QUESTION_ID,
        metadata: { status: "belum_dapat_diverifikasi" },
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/question-bank");
  });

  it("refuses a malformed request before the service", async () => {
    expect(await createOwnQuestionAction({ ...raw, topicId: "" })).toEqual({
      ok: false,
      reason: "topic",
    });
    expect(await createOwnQuestionAction({ ...raw, grade: 6 })).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(
      await createOwnQuestionAction({ ...raw, content: { ...content, stemMd: " " } }),
    ).toEqual({ ok: false, reason: "invalid", fields: ["stemMd"] });
    expect(mocks.createOwnQuestion).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "topic" }, { reason: "topic" }],
    [{ code: "conflict" }, { reason: "generic" }],
    [{ code: "invalidNote" }, { reason: "invalid_note" }],
    [
      { code: "dailyLimit", limit: 200 },
      { reason: "daily_limit", limit: 200 },
    ],
    [
      { code: "findings", findings: ["Pilihan bernilai sama: A dan B."] },
      { reason: "findings", findings: ["Pilihan bernilai sama: A dan B."] },
    ],
    // The service names a step by its place among the filled ones.
    [
      { code: "invalid", fields: ["steps.0"] },
      { reason: "invalid_math", fields: ["steps.1.textMd"] },
    ],
  ])("answers %j in words the form knows", async (error, expected) => {
    mocks.createOwnQuestion.mockResolvedValue({ ok: false, error });
    expect(await createOwnQuestionAction(raw)).toEqual({ ok: false, ...expected });
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("logs no question text when the save fails", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mocks.createOwnQuestion.mockRejectedValue(
      new Error("insert failed: Hitung $1 + 1$."),
    );
    expect(await createOwnQuestionAction(raw)).toEqual({ ok: false, reason: "generic" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Hitung");
  });
});
