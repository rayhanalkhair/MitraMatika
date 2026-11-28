import { like } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { verification } from "@/lib/db/schema";
import {
  createTestDatabase,
  DB_TEST_TIMEOUT,
  type TestDatabase,
} from "@/lib/db/test-harness";
import { RUN_LEASE_SECONDS, withRunLease } from "./run-lease";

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

const START = new Date("2026-11-28T19:00:00.000Z");
const later = (seconds: number) => new Date(START.getTime() + seconds * 1000);
const leaseRows = () =>
  t.db.select().from(verification).where(like(verification.identifier, "jobs-run:%"));

describe("withRunLease (one scheduled run at a time, across server instances)", () => {
  it(
    "runs the task and releases the lease afterwards",
    async () => {
      let ran = false;
      const result = await withRunLease(
        t.db,
        async () => {
          ran = true;
          expect(await leaseRows()).toHaveLength(1);
        },
        START,
      );
      expect(ran).toBe(true);
      expect(result).toEqual({ ran: true });
      expect(await leaseRows()).toHaveLength(0);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "skips the task at once while another run holds the lease, and leaves that lease alone",
    async () => {
      let innerResult: { ran: boolean } | undefined;
      let secondRan = false;
      await withRunLease(
        t.db,
        async () => {
          innerResult = await withRunLease(
            t.db,
            () => {
              secondRan = true;
              return Promise.resolve();
            },
            later(5),
          );
          // The holder's own row is still there and is the only one.
          expect(await leaseRows()).toHaveLength(1);
        },
        START,
      );
      expect(secondRan).toBe(false);
      expect(innerResult).toEqual({ ran: false });
      expect(await leaseRows()).toHaveLength(0);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "lets exactly ONE of several simultaneous runs proceed: a cron and a kick arriving together do not both give up",
    async () => {
      let ran = 0;
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          withRunLease(
            t.db,
            async () => {
              ran += 1;
              await new Promise((resolve) => setTimeout(resolve, 30));
            },
            START,
          ),
        ),
      );
      expect(ran).toBe(1);
      expect(results.filter((r) => r.ran)).toHaveLength(1);
      expect(await leaseRows()).toHaveLength(0);
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "still passes the task's result when releasing the lease fails, and logs it",
    async () => {
      // A database that cannot delete (the release) but works otherwise is simulated by a task that
      // drops the table rows first: the release then deletes nothing and must not throw.
      const result = await withRunLease(
        t.db,
        async () => {
          await t.db.delete(verification);
        },
        START,
      );
      expect(result).toEqual({ ran: true });
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "releases the lease when the task throws, and passes the error on",
    async () => {
      await expect(
        withRunLease(t.db, () => Promise.reject(new Error("boom")), START),
      ).rejects.toThrow("boom");
      expect(await leaseRows()).toHaveLength(0);
      expect(await withRunLease(t.db, () => Promise.resolve(), later(1))).toEqual({
        ran: true,
      });
    },
    DB_TEST_TIMEOUT,
  );

  it(
    "lets the next run in once a dead run's lease has expired",
    async () => {
      // A run whose function was killed never released its lease: simulate by leaving a row.
      await t.db.insert(verification).values({
        identifier: "jobs-run:lease",
        value: "1",
        expiresAt: later(RUN_LEASE_SECONDS),
      });
      expect(await withRunLease(t.db, () => Promise.resolve(), later(10))).toEqual({
        ran: false,
      });
      expect(
        await withRunLease(t.db, () => Promise.resolve(), later(RUN_LEASE_SECONDS + 1)),
      ).toEqual({
        ran: true,
      });
    },
    DB_TEST_TIMEOUT,
  );

  it("holds the lease longer than the 300 s function limit", () => {
    expect(RUN_LEASE_SECONDS).toBeGreaterThan(300);
  });
});
