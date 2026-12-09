import { describe, expect, it } from "vitest";
import type { RunningItem } from "@/features/beranda/service/dashboard";
import { aiNotice, LOW_REMAINDER } from "./ai-status";

const item = (over: Partial<RunningItem> = {}): RunningItem => ({
  requestId: "11111111-1111-4111-8111-111111111111",
  topicTitle: "Bilangan Bulat",
  quantity: 5,
  createdAt: "2026-11-08T05:00:00.000Z",
  jobStatus: "running",
  runAfter: null,
  progress: null,
  messageKey: null,
  ...over,
});

const quota = (remaining: number) => ({ limit: 30, remaining });

describe("aiNotice", () => {
  it("says nothing when all is well: no wait and more than six questions left", () => {
    expect(aiNotice([], quota(30))).toBeNull();
    expect(aiNotice([item(), item({ jobStatus: "queued" })], quota(7))).toBeNull();
    // An unreadable remainder hides the line rather than guessing.
    expect(aiNotice([], null)).toBeNull();
  });

  it("speaks up when a request waits for the AI quota", () => {
    expect(aiNotice([item(), item({ jobStatus: "deferred" })], quota(30))).toEqual({
      kind: "waiting",
    });
  });

  it("gives the remainder once it is six or fewer", () => {
    expect(LOW_REMAINDER).toBe(6);
    expect(aiNotice([], quota(6))).toEqual({ kind: "low", remaining: 6, limit: 30 });
    expect(aiNotice([], quota(0))).toEqual({ kind: "low", remaining: 0, limit: 30 });
  });

  it("puts the wait first when both apply", () => {
    expect(aiNotice([item({ jobStatus: "deferred" })], quota(2))).toEqual({
      kind: "waiting",
    });
  });
});
