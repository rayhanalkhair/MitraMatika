import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  authorizeAction: vi.fn(),
  saveAnswerDefaults: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/features/auth", () => ({ authorizeAction: mocks.authorizeAction }));
vi.mock("../service/answer-defaults", () => ({
  saveAnswerDefaults: mocks.saveAnswerDefaults,
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { saveAnswerDefaultsAction } from "./save-answer-defaults";

const RULES = { exactness: { kind: "round", places: 1 }, unit: "optional" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authorizeAction.mockResolvedValue({ ok: true, data: { userId: "user-1" } });
  mocks.saveAnswerDefaults.mockResolvedValue({ ok: true, data: undefined });
});

describe("saveAnswerDefaultsAction", () => {
  it("saves for the signed-in user only, dropping unknown keys", async () => {
    expect(
      await saveAnswerDefaultsAction({
        exactness: { ...RULES.exactness, amount: "3" },
        unit: "optional",
        userId: "someone-else",
      }),
    ).toEqual({ ok: true });
    expect(mocks.saveAnswerDefaults.mock.calls).toStrictEqual([
      [{ userId: "user-1", rules: RULES }],
    ]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it("changes nothing for an anonymous caller", async () => {
    mocks.authorizeAction.mockResolvedValue({ ok: false, error: "unauthenticated" });
    expect(await saveAnswerDefaultsAction(RULES)).toEqual({
      ok: false,
      error: "unauthenticated",
    });
    expect(mocks.saveAnswerDefaults).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses an invalid rule", async () => {
    for (const input of [null, "exact", {}, { ...RULES, unit: "sometimes" }]) {
      expect(await saveAnswerDefaultsAction(input), JSON.stringify(input)).toEqual({
        ok: false,
        error: "invalid",
      });
    }
    expect(mocks.saveAnswerDefaults).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("answers generic when the save fails", async () => {
    mocks.saveAnswerDefaults.mockResolvedValue({ ok: false, error: "generic" });
    expect(await saveAnswerDefaultsAction(RULES)).toEqual({
      ok: false,
      error: "generic",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
