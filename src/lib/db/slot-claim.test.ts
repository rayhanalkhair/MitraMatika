import { eq, like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verification } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { claimSlot } from "./slot-claim";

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

const START = new Date("2026-11-28T03:00:00.000Z");
const later = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const rows = (identifier = "slot:test") =>
  t.db.select().from(verification).where(eq(verification.identifier, identifier));

describe("claimSlot (one holder per identifier, decided by arrival order)", () => {
  it(
    "gives the first caller the slot and refuses a later one while it lives",
    async () => {
      const first = await claimSlot(t.db, "slot:test", START, 60);
      const second = await claimSlot(t.db, "slot:test", later(5), 60);
      expect(first.won).toBe(true);
      expect(second.won).toBe(false);
      // The loser removed its own row; the winner's row is untouched.
      expect(await rows()).toHaveLength(1);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "lets exactly ONE of several simultaneous callers win (none loses together with the others)",
    async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, () => claimSlot(t.db, "slot:test", START, 60)),
      );
      expect(results.filter((r) => r.won)).toHaveLength(1);
      expect(await rows()).toHaveLength(1);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "frees the slot when the winner releases it, and when its time is over",
    async () => {
      const first = await claimSlot(t.db, "slot:test", START, 60);
      await first.release();
      expect(await rows()).toHaveLength(0);
      expect((await claimSlot(t.db, "slot:test", later(1), 60)).won).toBe(true);
      expect((await claimSlot(t.db, "slot:test", later(30), 60)).won).toBe(false);
      expect((await claimSlot(t.db, "slot:test", later(62), 60)).won).toBe(true);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "keeps identifiers apart, and a loser's release never deletes the winner's row",
    async () => {
      const a = await claimSlot(t.db, "slot:a", START, 60);
      const b = await claimSlot(t.db, "slot:b", START, 60);
      expect([a.won, b.won]).toEqual([true, true]);
      const loser = await claimSlot(t.db, "slot:a", later(1), 60);
      expect(loser.won).toBe(false);
      // A loser writes nothing, even before its release.
      expect(await rows("slot:a")).toHaveLength(1);
      await loser.release();
      expect(await rows("slot:a")).toHaveLength(1);
      expect(
        await t.db
          .select()
          .from(verification)
          .where(like(verification.identifier, "slot:%")),
      ).toHaveLength(2);
    },
    DB_TEST_TIMEOUT,
  );
});
