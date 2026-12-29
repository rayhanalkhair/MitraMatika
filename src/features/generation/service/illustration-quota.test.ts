import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { usageEvents } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  USER_A,
  USER_B,
  type TestDatabase,
} from "@/lib/db/test-harness";
import {
  APP_DAILY_PICTURES,
  picturesLeftToday,
  reservePicture,
  TEACHER_DAILY_PICTURES,
} from "./illustration-quota";

// 2026-12-13 17:00 UTC is 00:00 on 14 December in Jakarta.
const NOW = new Date("2026-12-13T10:00:00Z");
const NEXT_DAY = new Date("2026-12-13T17:00:00Z");
const JOB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

let db: TestDatabase["db"];
beforeAll(async () => {
  ({ db } = await createTestDatabase());
}, DB_TEST_TIMEOUT);
beforeEach(async () => {
  await db.delete(usageEvents);
});

const reserve = (ownerId: string, now = NOW) =>
  reservePicture(db, { ownerId, jobId: JOB, now });

describe("reservePicture", () => {
  it("lets a teacher draw up to the daily cap, then refuses until the next day", async () => {
    expect(TEACHER_DAILY_PICTURES).toBe(10);
    for (let i = 0; i < TEACHER_DAILY_PICTURES; i += 1) {
      expect((await reserve(USER_A)).ok).toBe(true);
    }
    expect(await reserve(USER_A)).toEqual({ ok: false, error: "teacher" });
    expect(await picturesLeftToday(db, { ownerId: USER_A, now: NOW })).toBe(0);
    expect(await picturesLeftToday(db, { ownerId: USER_B, now: NOW })).toBe(10);
    expect((await reserve(USER_B)).ok).toBe(true);
    expect((await reserve(USER_A, NEXT_DAY)).ok).toBe(true);
    // Refusals write nothing.
    expect(await db.select().from(usageEvents)).toHaveLength(12);
  });

  it("refuses everyone once the app-wide cap is reached", async () => {
    expect(APP_DAILY_PICTURES).toBe(100);
    await db.insert(usageEvents).values(
      Array.from({ length: APP_DAILY_PICTURES }, () => ({
        ownerId: USER_A,
        event: "illustration_reserved",
        createdAt: NOW,
      })),
    );
    expect(await reserve(USER_B)).toEqual({ ok: false, error: "app" });
    expect(await picturesLeftToday(db, { ownerId: USER_B, now: NOW })).toBe(0);
    expect((await reserve(USER_B, NEXT_DAY)).ok).toBe(true);
  });

  it("counts only its own event", async () => {
    await db
      .insert(usageEvents)
      .values({ ownerId: USER_A, event: "generation_requested", createdAt: NOW });
    expect(await picturesLeftToday(db, { ownerId: USER_A, now: NOW })).toBe(10);
  });

  it("does not pass the cap when calls arrive together", async () => {
    const results = await Promise.all(Array.from({ length: 14 }, () => reserve(USER_A)));
    expect(results.filter((result) => result.ok)).toHaveLength(TEACHER_DAILY_PICTURES);
  });
});
