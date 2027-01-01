import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ANSWER_RULES, type AnswerRules } from "@/lib/answer-rules";
import { runAsUser } from "@/lib/db/client";
import { profiles } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { logger } from "@/lib/logger";

const mocks = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/db/runtime", () => ({ getDb: mocks.getDb }));

import {
  loadAnswerDefaults,
  readAnswerDefaults,
  saveAnswerDefaults,
  updateAnswerDefaults,
} from "./answer-defaults";

const UNKNOWN = "44444444-4444-4444-8444-444444444444";

const ROUND: AnswerRules = { exactness: { kind: "round", places: 2 }, unit: "optional" };
const TOLERANCE: AnswerRules = {
  exactness: { kind: "tolerance", amount: "0.5" },
  unit: "required",
};
const EXACT: AnswerRules = { exactness: { kind: "exact" }, unit: "optional" };

let t: TestDatabase;

const row = async (id: string) =>
  (await t.db.select().from(profiles).where(eq(profiles.id, id))).at(0);

beforeAll(async () => {
  t = await createTestDatabase();
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  await t.client.close();
});

beforeEach(async () => {
  vi.clearAllMocks();
  mocks.getDb.mockReturnValue(t.db);
  await t.db.update(profiles).set({ answerDefaults: null, updatedAt: new Date(0) });
});

describe("readAnswerDefaults", () => {
  it("gives the app default when nothing is stored", async () => {
    expect((await row(USER_A))?.answerDefaults).toBeNull();
    expect(await readAnswerDefaults(t.db, USER_A)).toEqual(DEFAULT_ANSWER_RULES);
  });

  it("gives the app default for an unreadable value", async () => {
    await t.db
      .update(profiles)
      .set({ answerDefaults: { exactness: { kind: "round", places: 9 } } })
      .where(eq(profiles.id, USER_A));
    expect(await readAnswerDefaults(t.db, USER_A)).toEqual(DEFAULT_ANSWER_RULES);
  });

  it("gives the app default for a user without a profile", async () => {
    expect(await readAnswerDefaults(t.db, UNKNOWN)).toEqual(DEFAULT_ANSWER_RULES);
  });
});

describe("updateAnswerDefaults", () => {
  it.each([ROUND, TOLERANCE, EXACT])("saves and reads back %o", async (rules) => {
    expect(await updateAnswerDefaults(t.db, { userId: USER_A, rules })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await readAnswerDefaults(t.db, USER_A)).toEqual(rules);
    expect((await row(USER_A))?.updatedAt.getTime()).toBeGreaterThan(0);
  });

  it("writes nothing for an invalid rule", async () => {
    const before = await row(USER_A);
    const invalid = [
      null,
      { exactness: { kind: "round", places: 4 }, unit: "required" },
      { exactness: { kind: "tolerance", amount: "0" }, unit: "required" },
      { exactness: { kind: "exact" } },
    ];
    for (const rules of invalid) {
      expect(
        await updateAnswerDefaults(t.db, {
          userId: USER_A,
          rules: rules as unknown as AnswerRules,
        }),
        JSON.stringify(rules),
      ).toEqual({ ok: false, error: "invalid" });
    }
    expect(await row(USER_A)).toEqual(before);
  });

  it("stores only the keys of a rule", async () => {
    await updateAnswerDefaults(t.db, {
      userId: USER_A,
      rules: { ...EXACT, userId: USER_B } as AnswerRules,
    });
    expect((await row(USER_A))?.answerDefaults).toEqual(EXACT);
  });

  it("answers notFound for an unknown user and creates no profile", async () => {
    expect(await updateAnswerDefaults(t.db, { userId: UNKNOWN, rules: ROUND })).toEqual({
      ok: false,
      error: "notFound",
    });
    expect(await row(UNKNOWN)).toBeUndefined();
  });
});

describe("two teachers", () => {
  it("on the service connection, a save or read for one leaves the other alone", async () => {
    const other = await row(USER_B);
    await updateAnswerDefaults(t.db, { userId: USER_A, rules: ROUND });
    expect(await row(USER_B)).toEqual(other);
    expect(await readAnswerDefaults(t.db, USER_B)).toEqual(DEFAULT_ANSWER_RULES);

    await updateAnswerDefaults(t.db, { userId: USER_B, rules: TOLERANCE });
    expect(await readAnswerDefaults(t.db, USER_A)).toEqual(ROUND);
    expect(await readAnswerDefaults(t.db, USER_B)).toEqual(TOLERANCE);
  });

  it("on the teacher's role, row security hides and protects the other", async () => {
    await updateAnswerDefaults(t.db, { userId: USER_B, rules: TOLERANCE });
    const other = await row(USER_B);

    await runAsUser(t.db, USER_A, async (tx) => {
      expect(await updateAnswerDefaults(tx, { userId: USER_A, rules: ROUND })).toEqual({
        ok: true,
        data: undefined,
      });
      expect(await readAnswerDefaults(tx, USER_A)).toEqual(ROUND);
      expect(await readAnswerDefaults(tx, USER_B)).toEqual(DEFAULT_ANSWER_RULES);
      expect(await updateAnswerDefaults(tx, { userId: USER_B, rules: EXACT })).toEqual({
        ok: false,
        error: "notFound",
      });
    });

    expect(await row(USER_B)).toEqual(other);
  });
});

describe("on the service connection", () => {
  it("saves and loads", async () => {
    expect(await saveAnswerDefaults({ userId: USER_A, rules: ROUND })).toEqual({
      ok: true,
      data: undefined,
    });
    expect(await loadAnswerDefaults(USER_A)).toEqual(ROUND);
  });

  it("answers generic when there is no profile to save to", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    expect(await saveAnswerDefaults({ userId: UNKNOWN, rules: ROUND })).toEqual({
      ok: false,
      error: "generic",
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain(UNKNOWN);
    warn.mockRestore();
  });

  it("logs a thrown database error by operation, without values, and answers null or generic", async () => {
    const log = vi.spyOn(logger, "error").mockImplementation(() => undefined);
    mocks.getDb.mockImplementation(() => {
      throw new Error('relation "profiles" does not exist');
    });
    expect(await loadAnswerDefaults(USER_A)).toBeNull();
    expect(await saveAnswerDefaults({ userId: USER_A, rules: TOLERANCE })).toEqual({
      ok: false,
      error: "generic",
    });
    expect(
      log.mock.calls.map(([fields]) => (fields as { operation: string }).operation),
    ).toEqual(["loadAnswerDefaults", "saveAnswerDefaults"]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(USER_A);
    expect(JSON.stringify(log.mock.calls)).not.toContain("tolerance");
    log.mockRestore();
  });
});
