import "server-only";
import { scheduleRun } from "@/lib/jobs/trigger";

/** Starts the job runner after a check was queued. */
export function startCheck(): void {
  try {
    scheduleRun();
  } catch {
    // The status poll of the question's page, or the daily run, starts it.
  }
}
