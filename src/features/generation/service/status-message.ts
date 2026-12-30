import type { ViewerFormat } from "@/lib/format-date";
import type { Translator } from "@/lib/i18n/translator";
import type { PublicJobStatus } from "@/lib/jobs/status";

export interface StatusMessage {
  tone: "info" | "waiting" | "success" | "error";
  title: string;
  detail?: string;
  // A line apart from the detail: what the teacher may do meanwhile (close the page).
  note?: string;
  // Share of the questions already written, 0 to 1, for the progress bar; absent when unknown.
  progress?: number;
}

// "14.30" (Indonesian) or "14:30" (English): the time in the viewer's timezone, 24-hour.
export function formatResumeTime(
  iso: string,
  { locale, timeZone }: ViewerFormat,
): string {
  // Plain Intl: the eval CLI loads this module, and next-intl needs the browser build of React.
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value > 0;

// A request written in several batches says which questions are being written: "6-10 dari 20".
function batchRange(
  progress: PublicJobStatus["progress"],
  t: Translator<"generate.status">,
): string | undefined {
  if (!progress) return undefined;
  const { batches, from, to, total } = progress;
  if (!isCount(batches) || batches < 2) return undefined;
  if (!isCount(from) || !isCount(to) || !isCount(total) || to < from) return undefined;
  const values = { from: String(from), to: String(to), total: String(total) };
  return from === to
    ? t("batchProgressOne", { from: values.from, total: values.total })
    : t("batchProgress", values);
}

function progressDetail(
  progress: PublicJobStatus["progress"],
  t: Translator<"generate.status">,
): string | undefined {
  if (!progress) return undefined;
  const range = batchRange(progress, t);
  if (range) return range;
  const { done, total } = progress;
  if (typeof done === "number" && typeof total === "number" && total > 0) {
    return t("progress", { done: String(done), total: String(total) });
  }
  return undefined;
}

// Questions before the batch being written are done ("6-10 dari 20" is 5 of 20); a one-batch
// request counts its steps.
function progressShare(
  progress: PublicJobStatus["progress"],
): { progress: number } | Record<string, never> {
  if (!progress) return {};
  const { batches, from, done, total } = progress;
  if (!isCount(total)) return {};
  // Nothing written yet draws no bar: an empty one says nothing the title does not.
  if (isCount(batches) && batches >= 2 && isCount(from) && from > 1 && from <= total) {
    return { progress: (from - 1) / total };
  }
  if (isCount(done) && done <= total) return { progress: done / total };
  return {};
}

function failureDetail(
  code: string | undefined,
  t: Translator<"generate.status">,
): string {
  switch (code) {
    case "unknown_job_type":
      return t("failedUnknownType");
    case "provider_unavailable":
      return t("failedProviderUnavailable");
    case "provider_misconfigured":
      return t("failedProviderMisconfigured");
    case "provider_busy":
      return t("failedProviderBusy");
    case "invalid_output":
      return t("failedInvalidOutput");
    case "request_too_large":
      return t("failedTooLarge");
    case "structural_failed":
      return t("failedStructural");
    case "persist_failed":
      return t("failedPersist");
    case "material_unrelated":
      return t("failedMaterialUnrelated");
    case "material_unavailable":
      return t("failedMaterialUnavailable");
    default:
      return t("failedGeneric");
  }
}

function rangeDetail(
  progress: PublicJobStatus["progress"],
  t: Translator<"generate.status">,
): { detail: string } | Record<string, never> {
  const range = batchRange(progress, t);
  return range ? { detail: range } : {};
}

// Only a request of several batches: its rest is written without the page (the follow-up run).
function closePageNote(
  progress: PublicJobStatus["progress"],
  t: Translator<"generate.status">,
): { note: string } | Record<string, never> {
  const batches = progress?.batches;
  return isCount(batches) && batches >= 2 ? { note: t("closePage") } : {};
}

export function describeJobStatus(
  job: Pick<PublicJobStatus, "status" | "progress" | "error" | "runAfter">,
  t: Translator<"generate.status">,
  view: ViewerFormat,
  now: Date = new Date(),
): StatusMessage {
  switch (job.status) {
    case "queued":
      return {
        tone: "info",
        title: t("queuedTitle"),
        ...closePageNote(job.progress, t),
        ...progressShare(job.progress),
      };
    case "running":
      return {
        tone: "info",
        title: t("runningTitle"),
        detail: progressDetail(job.progress, t),
        ...closePageNote(job.progress, t),
        ...progressShare(job.progress),
      };
    case "deferred": {
      // A resume time that has passed would read as a stale promise (S-03).
      if (new Date(job.runAfter).getTime() <= now.getTime()) {
        return {
          tone: "waiting",
          title: t("deferredSoonTitle"),
          ...rangeDetail(job.progress, t),
          ...closePageNote(job.progress, t),
          ...progressShare(job.progress),
        };
      }
      const time = formatResumeTime(job.runAfter, view);
      const key = job.progress?.messageKey;
      const title =
        key === "quota_minute"
          ? t("deferredMinuteTitle", { time })
          : key === "provider_rate_limited"
            ? t("deferredProviderTitle", { time })
            : t("deferredTitle", { time });
      // Waits of a minute or so are chained by the app (the follow-up run); a daily wait is not.
      const short = key === "quota_minute" || key === "provider_rate_limited";
      return {
        tone: "waiting",
        title,
        ...rangeDetail(job.progress, t),
        ...(short ? closePageNote(job.progress, t) : {}),
        ...progressShare(job.progress),
      };
    }
    case "succeeded":
      return {
        tone: "success",
        title: t("succeededTitle"),
        detail: t("succeededDetail"),
      };
    case "failed":
      return {
        tone: "error",
        title: t("failedTitle"),
        detail: failureDetail(job.error?.code, t),
      };
    case "cancelled":
      return { tone: "info", title: t("cancelledTitle") };
  }
}
