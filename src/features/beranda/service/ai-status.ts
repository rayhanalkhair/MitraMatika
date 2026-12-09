import type { RunningItem } from "@/features/beranda/service/dashboard";

export interface AiStatus {
  kind: "waiting" | "working" | "ready";
  detail?: string;
}

// Honest order: deferred beats working beats ready. The deferred job is always one of the running
// rows and that row carries the resume wording, so the status line keeps only its heading (S-04).
export function aiStatus(running: RunningItem[]): AiStatus {
  if (running.some((r) => r.jobStatus === "deferred")) return { kind: "waiting" };
  if (running.length > 0) return { kind: "working" };
  return { kind: "ready" };
}
