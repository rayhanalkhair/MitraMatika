import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readAnswerDefaults } from "./answer-defaults";
import { DEFAULT_ANSWER_RULES } from "./answer-rules";
import { profiles } from "./db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  type TestDatabase,
} from "./db/test-harness";

const UNKNOWN = "44444444-4444-4444-8444-444444444444";

let t: TestDatabase;

beforeAll(async () => {
  t = await createTestDatabase();
}, DB_TEST_TIMEOUT);

afterAll(async () => {
  await t.client.close();
});

beforeEach(async () => {
  await t.db.update(profiles).set({ answerDefaults: null });
});

describe("readAnswerDefaults", () => {
  it("gives the app default when nothing is stored", async () => {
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
