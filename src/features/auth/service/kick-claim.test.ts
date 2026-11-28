import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verification } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { claimKickSlot, KICK_CLAIM_SECONDS } from "./kick-claim";

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
}, DB_TEST_TIMEOUT);
afterAll(async () => {
  await t.client.close();
});
beforeEach(async () => {
  await t.db.delete(verification);
});

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const START = new Date("2026-11-28T03:00:00.000Z");
const later = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const liveRows = () =>
  t.db.select().from(verification).where(like(verification.identifier, "jobs-kick:%"));

describe("claimKickSlot (one runner start per teacher per interval, across server instances)", () => {
  it(
    "gives the first caller the slot and refuses the next one inside the interval",
    async () => {
      expect(await claimKickSlot(t.db, A, START)).toBe(true);
      expect(await claimKickSlot(t.db, A, later(1))).toBe(false);
      expect(await claimKickSlot(t.db, A, later(KICK_CLAIM_SECONDS - 1))).toBe(false);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "gives the slot again once the interval has passed",
    async () => {
      expect(await claimKickSlot(t.db, A, START)).toBe(true);
      expect(await claimKickSlot(t.db, A, later(KICK_CLAIM_SECONDS + 1))).toBe(true);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "lets exactly one of several simultaneous polls win, so nobody loses together with the others",
    async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, () => claimKickSlot(t.db, A, START)),
      );
      expect(results.filter(Boolean)).toHaveLength(1);
      expect(await liveRows()).toHaveLength(1);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "keeps teachers apart: one teacher cannot use up another's slot",
    async () => {
      expect(await claimKickSlot(t.db, A, START)).toBe(true);
      expect(await claimKickSlot(t.db, B, later(1))).toBe(true);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "leaves exactly one live row per teacher, so a refused caller does not extend the window",
    async () => {
      await claimKickSlot(t.db, A, START);
      for (let i = 1; i <= 5; i += 1) await claimKickSlot(t.db, A, later(i));
      const rows = await liveRows();
      expect(rows).toHaveLength(1);
      // Still free exactly one interval after the FIRST claim, not after the last refusal.
      expect(await claimKickSlot(t.db, A, later(KICK_CLAIM_SECONDS + 1))).toBe(true);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "stores only the teacher's internal id, no address or name",
    async () => {
      await claimKickSlot(t.db, A, START);
      const [row] = await t.db
        .select()
        .from(verification)
        .where(eq(verification.identifier, `jobs-kick:${A}`));
      expect(row.value).toBe("1");
    },
    DB_TEST_TIMEOUT,
  );
});
