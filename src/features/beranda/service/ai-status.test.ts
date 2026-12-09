import { describe, expect, it } from "vitest";
import type { RunningItem } from "@/features/beranda/service/dashboard";
import { aiStatus } from "./ai-status";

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

describe("aiStatus", () => {
  it("is ready for an empty list", () => {
    expect(aiStatus([])).toEqual({ kind: "ready" });
  });

  it("is working for queued or running jobs", () => {
    expect(aiStatus([item({ jobStatus: "queued" })]).kind).toBe("working");
    expect(aiStatus([item()]).kind).toBe("working");
  });

  it("deferred beats running and leaves the resume time to its running row", () => {
    const deferred = item({
      jobStatus: "deferred",
      runAfter: "2026-11-08T07:30:00.000Z",
      messageKey: "quota_minute",
    });
    const result = aiStatus([item(), deferred]);
    expect(result).toEqual({ kind: "waiting" });
  });

  it("does not throw on a deferred job without a resume time", () => {
    expect(aiStatus([item({ jobStatus: "deferred" })]).kind).toBe("waiting");
  });
});
