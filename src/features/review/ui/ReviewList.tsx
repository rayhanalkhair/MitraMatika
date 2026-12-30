"use client";

import { DEFAULT_GRADE, type Grade } from "@/lib/grades";
import { generateHref, type AnswerRows } from "@/lib/navigation/generate-href";
import { ANSWER_ROWS, answerRowOf, HITUNGAN_VARIANT } from "@/lib/question-types";
import type { RequestReview } from "../service/review";
import { memo, useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useJobStatus } from "@/lib/jobs/client/use-job-status";
import { CurriculumPanel } from "./CurriculumPanel";
import { QuestionCard } from "./QuestionCard";
import { usePictureControl } from "./PictureControl";
import type { ReviewQuestion } from "../service/review";
import { useRegenerateControl } from "./RegenerateControl";
import {
  filterCounts,
  matchesFilter,
  ReviewFilters,
  type ReviewFilter,
} from "./ReviewFilters";
import { ApproveAllPassed } from "./ApproveAllPassed";
import { ReviewToastProvider } from "./ReviewToasts";
import { SaveToBankBar } from "./SaveToBankBar";
import { StandingNotice } from "./StandingNotice";
import { StimulusGroup } from "./StimulusGroup";
import type { ReviewJobStatus } from "./review-client";
import type { JobState } from "./status-meta";
import { useQuestionDecision } from "./use-question-decision";
import { useRequestReview } from "./use-request-review";

function ReviewSkeleton() {
  const t = useTranslations("review");
  return (
    <section aria-busy="true" className="flex min-w-0 flex-col gap-4">
      <span className="sr-only">{t("loading")}</span>
      <ol aria-hidden="true" className="flex flex-col gap-4">
        {[0, 1, 2].map((n) => (
          <li
            key={n}
            className="flex flex-col gap-3 rounded-lg border border-l-4 border-l-transparent bg-card p-4 shadow-card motion-safe:animate-pulse"
          >
            <div className="h-4 w-1/4 rounded bg-muted" />
            <div className="h-4 w-full rounded bg-muted" />
            <div className="h-4 w-3/4 rounded bg-muted" />
            <div className="h-10 w-full rounded-lg bg-muted" />
          </li>
        ))}
      </ol>
    </section>
  );
}

// One card with its "Buat ulang" (once the job has finished): the regenerate control's state lives
// here so its button can sit in the card's action row. Memoized: a decision on one card leaves the
// other cards (and their KaTeX) alone; every prop is a value or a stable callback, and the list
// keeps unchanged question objects (the query's structural sharing).
const ReviewItem = memo(function ReviewItem({
  number,
  requestId,
  question,
  jobState,
  decide,
  pending,
  error,
  onSettled,
  inSet,
}: {
  inSet: boolean;
  number: number;
  requestId: string;
  question: ReviewQuestion;
  jobState: JobState;
  decide: ReturnType<typeof useQuestionDecision>["decide"];
  pending: boolean;
  error: string | null;
  onSettled: () => void;
}) {
  const regenerate = useRegenerateControl({ question, onSettled });
  const finished = jobState === "finished";
  const picture = usePictureControl({ question, enabled: finished, onSettled });
  return (
    <QuestionCard
      number={number}
      question={question}
      jobState={jobState}
      onDecide={(action, overrideNote) => void decide(question, action, overrideNote)}
      pending={pending}
      error={error}
      editHref={
        finished && !question.banked
          ? `/question-bank/${question.questionId}/edit?next=${encodeURIComponent(`/generate/${requestId}`)}`
          : undefined
      }
      regenerate={finished ? regenerate.toggle : undefined}
      pictureActions={picture.actions}
      footer={finished ? regenerate.panel : undefined}
      pictureStatus={picture.status}
      inSet={inSet}
    />
  );
});

// The questions of one stimulus set go together, where its first one stands; every other question
// is a run of its own.
function setRuns<T extends { question: ReviewQuestion }>(entries: T[]): T[][] {
  const runs = new Map<string, T[]>();
  for (const entry of entries) {
    const key = entry.question.stimulus?.id ?? entry.question.questionId;
    const run = runs.get(key);
    if (run) run.push(entry);
    else runs.set(key, [entry]);
  }
  return [...runs.values()];
}

// What was asked for and not written, per answer row.
function missingRows(asked: AnswerRows, written: RequestReview["questions"]): AnswerRows {
  const keys = written.map((question) =>
    answerRowOf(
      question.type,
      question.type === "complex_choice"
        ? question.variant
        : question.type === "short_answer" && question.hitungan
          ? HITUNGAN_VARIANT
          : undefined,
    ),
  );
  return Object.fromEntries(
    ANSWER_ROWS.map((row) => [
      row.key,
      Math.max(0, (asked[row.key] ?? 0) - keys.filter((key) => key === row.key).length),
    ]),
  );
}

export function ReviewList({
  requestId,
  jobId,
  grade = DEFAULT_GRADE,
  topicKey,
  rows,
}: {
  requestId: string;
  jobId: string | null;
  // The request's grade and topic, for "Buat n soal lagi" when fewer questions came than asked for.
  grade?: Grade | undefined;
  topicKey?: string;
  // The isian singkat rows asked for, so the missing questions keep their types.
  rows?: AnswerRows;
}) {
  const job = useJobStatus(jobId);

  // Unknown (undefined) only while the job status is still loading for a real job. Without a job,
  // or when the job answer is signed-out/not-found, there is nothing to wait for: stop polling.
  let jobStatus: ReviewJobStatus;
  if (jobId === null) jobStatus = "stopped";
  else if (job.data?.kind === "ok") jobStatus = job.data.job.status;
  else if (job.data) jobStatus = "stopped";
  else if (job.isError) jobStatus = "unreachable";
  else jobStatus = undefined;

  const jobState: JobState =
    jobStatus === "stopped" ||
    jobStatus === "succeeded" ||
    jobStatus === "failed" ||
    jobStatus === "cancelled"
      ? "finished"
      : jobStatus === "deferred"
        ? "deferred"
        : "running";
  const query = useRequestReview(requestId, jobStatus);
  const { refetch } = query;
  // A finished regeneration or a restore changed a question: read the list again.
  const refreshReview = useCallback(() => {
    void refetch();
  }, [refetch]);
  const decision = useQuestionDecision(requestId);

  const review = query.data?.kind === "ok" ? query.data.review : null;
  const hasQuestions = review !== null && review.questions.length > 0;
  const t = useTranslations("review");
  const tStatus = useTranslations("generate.status");
  const readyCount =
    review?.questions.filter((q) => q.decision === "approved" && !q.banked).length ?? 0;

  // A filter keeps the questions it matched when chosen, so a card the teacher just decided stays
  // in view (collapsed, with Batalkan) instead of vanishing under her finger. Questions that arrive
  // later join when they match; choosing a filter again takes a fresh look.
  const [filter, setFilter] = useState<{ kind: ReviewFilter; ids: ReadonlySet<string> }>({
    kind: "all",
    ids: new Set(),
  });
  const chooseFilter = (kind: ReviewFilter) => {
    setFilter({
      kind,
      ids: new Set(
        (review?.questions ?? [])
          .filter((question) => matchesFilter(question, kind, jobState))
          .map((question) => question.questionId),
      ),
    });
  };
  const visible = (review?.questions ?? [])
    .map((question, index) => ({ question, number: index + 1 }))
    .filter(
      ({ question }) =>
        filter.ids.has(question.questionId) ||
        matchesFilter(question, filter.kind, jobState),
    );

  // The list is fetched once the job has finished and takes a moment: show a placeholder meanwhile
  // (S-20). Not while the job still runs (no list yet by design) or after a failed load.
  const loading = jobStatus === "succeeded" && !query.data && !query.isError;

  // The live region stays mounted (empty) so the first count is announced when it is filled.
  return (
    <ReviewToastProvider>
      <div role="status" className="sr-only">
        {hasQuestions ? t("ready", { count: review.questions.length }) : ""}
      </div>
      {loading && <ReviewSkeleton />}
      {!loading && !review && query.isError && jobStatus === "succeeded" && (
        <p className="text-sm text-muted-foreground">{tStatus("reconnecting")}</p>
      )}
      {hasQuestions && (
        <section
          aria-labelledby="review-heading"
          className="flex w-full min-w-0 flex-col gap-4"
        >
          <h2 id="review-heading" className="font-heading text-xl font-bold">
            {t("heading")}
          </h2>
          <StandingNotice />
          {jobState !== "finished" && review.questions.length < review.requested && (
            <p className="text-sm text-muted-foreground">
              {t("showing", {
                shown: review.questions.length,
                requested: review.requested,
              })}{" "}
              {t("writingMore")}
            </p>
          )}
          {jobState === "finished" && review.questions.length < review.requested && (
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
              {t("partial", {
                shown: review.questions.length,
                requested: review.requested,
              })}
              {topicKey && (
                <Link
                  href={generateHref(
                    grade,
                    topicKey,
                    review.requested - review.questions.length,
                    rows && missingRows(rows, review.questions),
                  )}
                  className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
                >
                  {t("makeMore", { count: review.requested - review.questions.length })}
                </Link>
              )}
            </p>
          )}
          {review.pictureSkips?.limit !== undefined && (
            <p className="text-sm text-muted-foreground">
              {t("picture.skipped.limit", {
                limit: String(review.pictureSkips.limit),
              })}
            </p>
          )}
          {review.pictureSkips?.appFull && (
            <p className="text-sm text-muted-foreground">
              {t("picture.skipped.appFull")}
            </p>
          )}
          {review.pictureSkips?.unavailable && (
            <p className="text-sm text-muted-foreground">
              {t("picture.skipped.unavailable")}
            </p>
          )}
          {review.pictureSkips?.noScene && (
            <p className="text-sm text-muted-foreground">
              {t("picture.skipped.noScene")}
            </p>
          )}
          {review.pictureSkips?.decided && (
            <p className="text-sm text-muted-foreground">
              {t("picture.skipped.decided")}
            </p>
          )}
          {query.isError && (
            <p className="text-sm text-muted-foreground">{tStatus("reconnecting")}</p>
          )}
          <ReviewFilters
            value={filter.kind}
            counts={filterCounts(review.questions, jobState)}
            onChange={chooseFilter}
          />
          {visible.length === 0 ? (
            <p className="rounded-lg border bg-card p-4 text-sm text-muted-foreground">
              {t(
                `filters.empty.${filter.kind === "needsReview" ? "needsReview" : "undecided"}`,
              )}
            </p>
          ) : (
            <ol className="flex flex-col gap-4">
              {setRuns(visible).map((run) => {
                const items = run.map(({ question, number }) => (
                  <li key={question.questionId}>
                    <ReviewItem
                      number={number}
                      requestId={requestId}
                      question={question}
                      jobState={jobState}
                      decide={decision.decide}
                      pending={decision.isPending(question.questionId)}
                      error={decision.errorFor(question.questionId)}
                      onSettled={refreshReview}
                      inSet={question.stimulus !== undefined}
                    />
                  </li>
                ));
                const { stimulus } = run[0].question;
                if (!stimulus) return items;
                // The whole set, also the questions a filter leaves out.
                const set = review.questions
                  .map((question, index) => ({ question, number: index + 1 }))
                  .filter(({ question }) => question.stimulus?.id === stimulus.id);
                return (
                  <li key={run[0].question.questionId}>
                    <StimulusGroup
                      stimulus={stimulus}
                      from={set[0].number}
                      to={set[set.length - 1].number}
                      members={set.map(({ question }) => ({
                        questionId: question.questionId,
                        rowVersion: question.rowVersion,
                      }))}
                      editable={jobState === "finished"}
                      onSaved={refreshReview}
                    >
                      {items}
                    </StimulusGroup>
                  </li>
                );
              })}
            </ol>
          )}
          {review.curriculum && <CurriculumPanel curriculum={review.curriculum} />}
          <SaveToBankBar
            requestId={requestId}
            readyCount={readyCount}
            approveAll={
              <ApproveAllPassed
                requestId={requestId}
                questions={review.questions}
                jobState={jobState}
              />
            }
          />
        </section>
      )}
    </ReviewToastProvider>
  );
}
