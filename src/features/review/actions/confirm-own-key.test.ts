import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  confirmOwnKey: vi.fn(),
  runAsUser: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/features/auth/service/guard", () => ({
  authorizeAction: mocks.authorizeAction,
}));
vi.mock("@/lib/db/runtime", () => ({ getDb: () => ({ db: true }) }));
vi.mock("@/lib/db/client", () => ({ runAsUser: mocks.runAsUser }));
vi.mock("../service/own-check", () => ({ confirmOwnKey: mocks.confirmOwnKey }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { confirmOwnKeyAction } from "./confirm-own-key";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const input = {
  questionId: "22222222-2222-4222-8222-222222222222",
  versionId: "33333333-3333-4333-8333-333333333333",
  rowVersion: 2,
  note: "Sudah saya hitung ulang.",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorizeAction.mockResolvedValue({ ok: true, data: { userId: USER_ID } });
  mocks.runAsUser.mockImplementation(
    (_db: unknown, _userId: string, work: (tx: unknown) => unknown) => work({ tx: true }),
  );
  mocks.confirmOwnKey.mockResolvedValue("saved");
});

describe("confirmOwnKeyAction", () => {
  it("stores it as the signed-in owner, under row-level security", async () => {
    expect(await confirmOwnKeyAction({ ...input, ownerId: "other" })).toEqual({
      ok: true,
    });
    expect(mocks.runAsUser).toHaveBeenCalledWith(
      { db: true },
      USER_ID,
      expect.any(Function),
    );
    expect(mocks.confirmOwnKey).toHaveBeenCalledWith(
      { tx: true },
      expect.objectContaining({ ...input, ownerId: USER_ID }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith(
      `/question-bank/${input.questionId}`,
    );
  });

  it.each(["not_found", "conflict", "invalid_note"])(
    "passes the refusal %s on",
    async (reason) => {
      mocks.confirmOwnKey.mockResolvedValue(reason);
      expect(await confirmOwnKeyAction(input)).toEqual({ ok: false, reason });
    },
  );

  it("refuses a visitor and a malformed request before the database", async () => {
    mocks.authorizeAction.mockResolvedValueOnce({ ok: false });
    expect(await confirmOwnKeyAction(input)).toEqual({ ok: false, reason: "signed_out" });
    expect(await confirmOwnKeyAction({ ...input, rowVersion: "2" })).toEqual({
      ok: false,
      reason: "generic",
    });
    expect(mocks.confirmOwnKey).not.toHaveBeenCalled();
  });
});
