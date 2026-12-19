import { describe, expect, it } from "vitest";
import {
  lockWaitMs,
  MAX_LOCK_WAIT_MS,
  MAX_PROVIDER_DEFERRALS,
  MIN_REMAINING_MS,
  pgCodeOf,
  PROVIDER_RETRY_CEIL_MS,
  PROVIDER_RETRY_FLOOR_MS,
  providerRetryDelayMs,
} from "./step-support";

describe("pgCodeOf", () => {
  it("reads the code on the error and along its cause chain", () => {
    expect(pgCodeOf({ code: "55P03" })).toBe("55P03");
    expect(pgCodeOf(new Error("x", { cause: { cause: { code: "23505" } } }))).toBe(
      "23505",
    );
  });

  it("returns an empty string when there is none", () => {
    expect(pgCodeOf(new Error("plain"))).toBe("");
    expect(pgCodeOf("text")).toBe("");
  });
});

describe("lockWaitMs", () => {
  it("leaves the minimum remaining time for the call itself", () => {
    expect(lockWaitMs(1_000_000 + 240_000, 1_000_000)).toBe(240_000 - MIN_REMAINING_MS);
  });

  it("never goes below one second", () => {
    expect(lockWaitMs(1_000_000 + 10_000, 1_000_000)).toBe(1_000);
  });

  it("never waits longer than the function itself can run", () => {
    expect(lockWaitMs(1_000_000 + 600_000, 1_000_000)).toBe(MAX_LOCK_WAIT_MS);
    expect(MAX_LOCK_WAIT_MS).toBe(300_000);
  });

  it("stays a value Postgres accepts for lock_timeout, whatever the two clocks are", () => {
    // A deadline from the real clock against a clock frozen in the past: the gap grows each day.
    const frozen = Date.parse("2026-11-20T03:00:00.000Z");
    const wait = lockWaitMs(Date.now() + 240_000, frozen);
    expect(wait).toBe(MAX_LOCK_WAIT_MS);
    expect(wait).toBeLessThan(2 ** 31 - 1);
    expect(lockWaitMs(Number.MAX_SAFE_INTEGER, 0)).toBe(MAX_LOCK_WAIT_MS);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    "is one second for a deadline of %s",
    (deadline) => {
      expect(lockWaitMs(deadline, 1_000_000)).toBe(1_000);
    },
  );
});

describe("providerRetryDelayMs", () => {
  it("floors a short or missing retry-after at one minute", () => {
    expect(providerRetryDelayMs(undefined)).toBe(PROVIDER_RETRY_FLOOR_MS);
    expect(providerRetryDelayMs(5_000)).toBe(PROVIDER_RETRY_FLOOR_MS);
  });

  it("keeps a wait inside the window and caps a long one", () => {
    expect(providerRetryDelayMs(120_000)).toBe(120_000);
    expect(providerRetryDelayMs(10 * 3_600_000)).toBe(PROVIDER_RETRY_CEIL_MS);
  });

  it("allows five deferrals per job", () => {
    expect(MAX_PROVIDER_DEFERRALS).toBe(5);
  });
});
