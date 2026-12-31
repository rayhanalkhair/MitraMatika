import {
  AiImageError,
  AiOutputError,
  AiPolicyError,
  AiProviderError,
  AiQuotaError,
  type createGateway,
} from "@/lib/ai";

export type Gateway = ReturnType<typeof createGateway>;

// A model call can take up to about a minute (two 30 s provider timeouts) and the function is
// killed at 300 s, so a step must not start with less than this left of the runner's budget.
export const MIN_REMAINING_MS = 90_000;
// When the per-minute (not the daily) budget refuses a call, try again after this long.
export const QUOTA_RETRY_MS = 60_000;

// Postgres error code, found on the error itself or anywhere along its cause chain (Drizzle wraps).
export function pgCodeOf(error: unknown): string {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current instanceof Object; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = (current as { cause?: unknown }).cause;
  }
  return "";
}

// The most a step may wait for a lock: the function's own maximum run (maxDuration 300 s). A
// deadline and a clock that disagree (a test clock frozen in the past) must not reach Postgres as a
// lock_timeout past its integer range (22023).
export const MAX_LOCK_WAIT_MS = 300_000;

// How long a step may wait for a model lock: whatever is left of the runner budget after the call
// itself needs its minimum, never less than a second and never more than MAX_LOCK_WAIT_MS. An
// integer, never user input.
export function lockWaitMs(deadlineMs: number, nowMs: number): number {
  const left = Math.floor(deadlineMs - nowMs - MIN_REMAINING_MS);
  if (!Number.isFinite(left)) return 1_000;
  return Math.min(MAX_LOCK_WAIT_MS, Math.max(1_000, left));
}

// A provider 429 defers the job (without using an attempt) at most this many times; the next one
// fails the attempt so a revoked or permanently throttled key cannot loop forever.
export const MAX_PROVIDER_DEFERRALS = 5;
export const PROVIDER_RETRY_FLOOR_MS = 60_000;
export const PROVIDER_RETRY_CEIL_MS = 3_600_000;

// How long to wait after a provider 429: the provider's own retry-after (already clamped when it
// was parsed), at least a minute, at most an hour.
export function providerRetryDelayMs(retryAfterMs: number | undefined): number {
  const wait = retryAfterMs ?? PROVIDER_RETRY_FLOOR_MS;
  return Math.min(Math.max(wait, PROVIDER_RETRY_FLOOR_MS), PROVIDER_RETRY_CEIL_MS);
}

/** A gateway refusal raised before any provider call (images, policy, budget). */
export function neverSent(
  error: unknown,
  spent: { inputTokens: number; outputTokens: number },
): boolean {
  return (
    spent.inputTokens === 0 &&
    spent.outputTokens === 0 &&
    (error instanceof AiQuotaError ||
      error instanceof AiPolicyError ||
      error instanceof AiImageError)
  );
}

// The ai_calls error code for a failed model call (never the provider's message).
export function aiErrorCode(error: unknown): string {
  if (error instanceof AiProviderError) {
    return error.kind === "auth_failed" ? "provider_auth_failed" : "provider_error";
  }
  if (error instanceof AiQuotaError) return "quota_deferred";
  if (error instanceof AiOutputError) return "invalid_output";
  if (error instanceof AiPolicyError) return error.code;
  return "provider_error";
}
