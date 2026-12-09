import type { RunningItem } from "@/features/beranda/service/dashboard";

// Beranda names the AI only when the teacher should know something: a request waiting for the AI
// quota, or six or fewer of today's questions left. Otherwise it says nothing.
export const LOW_REMAINDER = 6;

export type AiNotice =
  { kind: "waiting" } | { kind: "low"; remaining: number; limit: number };

export function aiNotice(
  running: RunningItem[],
  quota: { limit: number; remaining: number } | null,
): AiNotice | null {
  if (running.some((r) => r.jobStatus === "deferred")) return { kind: "waiting" };
  if (quota && quota.remaining <= LOW_REMAINDER) {
    return { kind: "low", remaining: quota.remaining, limit: quota.limit };
  }
  return null;
}
