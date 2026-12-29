"use client";

import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  decideQuestionAction,
  decideQuestionsAction,
} from "@/features/generation/actions/create-request";
import type {
  BatchDecisionActionResult,
  DecisionActionResult,
} from "@/features/generation/actions/create-request";
import type { DecisionAction } from "@/features/review/service/decision";
import type { ReviewQuestion } from "@/features/review/service/review";
import { patchReviewDecision, type ReviewResult } from "./review-client";
import { reviewQueryKey } from "./review-query";

interface Vars {
  question: ReviewQuestion;
  action: DecisionAction;
  overrideNote?: string;
}
type Failure = Extract<DecisionActionResult, { ok: false }>;
type Success = Extract<DecisionActionResult, { ok: true }>;

// A decision failure reason maps to a key under `review.decision.errors`.
const REASON_KEY = {
  already_saved: "alreadySaved",
  conflict: "conflict",
  not_found: "notFound",
  override_required: "overrideRequired",
  invalid_note: "invalidNote",
  not_ready: "notReady",
  not_passed: "notPassed",
  signed_out: "signedOut",
  invalid: "invalid",
  generic: "generic",
} as const satisfies Record<Failure["reason"], string>;

const DECISION_OF = { approve: "approved", reject: "rejected", reset: "draft" } as const;

class DecisionFailure extends Error {
  constructor(readonly failure: Failure) {
    super(failure.reason);
  }
}

export type BatchOutcome =
  { ok: true; applied: string[]; refused: string[] } | { ok: false };

/**
 * "Setujui semua yang lolos" and its undo: one server call for several questions. The list shows
 * the decision at once; refused questions roll back one by one, a failed call rolls back all.
 */
export function useBatchDecision(requestId: string) {
  const queryClient = useQueryClient();
  const queryKey = reviewQueryKey(requestId);
  const [pending, setPending] = useState(false);

  // Write the decision fields of some questions, leaving the rest of each row (a poll may be newer).
  const patch = (
    fields: Map<string, Pick<ReviewQuestion, "decision" | "override" | "rowVersion">>,
  ) => {
    const current = queryClient.getQueryData<ReviewResult>(queryKey);
    if (current?.kind !== "ok") return;
    const patched: ReviewResult = {
      kind: "ok",
      review: {
        ...current.review,
        questions: current.review.questions.map((item) => {
          const next = fields.get(item.questionId);
          return next ? { ...item, ...next } : item;
        }),
      },
    };
    queryClient.setQueryData(queryKey, patched);
  };

  const run = async (
    action: "approve" | "reset",
    targets: ReviewQuestion[],
  ): Promise<BatchOutcome> => {
    if (targets.length === 0) return { ok: true, applied: [], refused: [] };
    setPending(true);
    await queryClient.cancelQueries({ queryKey });
    const before = new Map(
      targets.map((q) => [
        q.questionId,
        { decision: q.decision, override: q.override, rowVersion: q.rowVersion },
      ]),
    );
    patch(
      new Map(
        targets.map((q) => [
          q.questionId,
          { decision: DECISION_OF[action], override: false, rowVersion: q.rowVersion },
        ]),
      ),
    );
    try {
      let result: BatchDecisionActionResult;
      try {
        result = await decideQuestionsAction({
          action,
          items: targets.map((q) => ({
            questionId: q.questionId,
            versionId: q.versionId,
            rowVersion: q.rowVersion,
          })),
        });
      } catch {
        result = { ok: false, reason: "generic" };
      }
      if (!result.ok) {
        patch(before);
        return { ok: false };
      }
      const applied: string[] = [];
      const refused: string[] = [];
      const synced = new Map<
        string,
        Pick<ReviewQuestion, "decision" | "override" | "rowVersion">
      >();
      for (const item of result.results) {
        if (item.ok) {
          applied.push(item.questionId);
          synced.set(item.questionId, {
            decision: item.decision,
            override: item.override,
            rowVersion: item.rowVersion,
          });
        } else {
          refused.push(item.questionId);
          const old = before.get(item.questionId);
          if (old) synced.set(item.questionId, old);
        }
      }
      patch(synced);
      return { ok: true, applied, refused };
    } finally {
      setPending(false);
      void queryClient.invalidateQueries({ queryKey });
    }
  };

  // Undo by id: the row versions come from the list as it is now (the approval bumped them).
  const undo = async (questionIds: string[]): Promise<BatchOutcome> => {
    const current = queryClient.getQueryData<ReviewResult>(queryKey);
    const wanted = new Set(questionIds);
    const targets =
      current?.kind === "ok"
        ? current.review.questions.filter(
            (q) => wanted.has(q.questionId) && q.decision === "approved" && !q.banked,
          )
        : [];
    return run("reset", targets);
  };

  return { run, undo, pending };
}

export function useQuestionDecision(requestId: string) {
  const t = useTranslations("review.decision.errors");
  const queryClient = useQueryClient();
  const queryKey = reviewQueryKey(requestId);
  const [messages, setMessages] = useState<Record<string, string>>({});
  // Several decisions on different questions can be in flight at once.
  const [pendingQuestionIds, setPendingQuestionIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const clearError = (questionId: string) => {
    setMessages((current) => {
      if (!(questionId in current)) return current;
      return Object.fromEntries(
        Object.entries(current).filter(([id]) => id !== questionId),
      );
    });
  };

  const mutation = useMutation<
    Success,
    Error,
    Vars,
    { previousQuestion: ReviewQuestion | undefined }
  >({
    mutationFn: async ({ question, action, overrideNote }) => {
      let result: DecisionActionResult;
      try {
        result = await decideQuestionAction({
          questionId: question.questionId,
          versionId: question.versionId,
          rowVersion: question.rowVersion,
          action,
          ...(overrideNote !== undefined ? { overrideNote } : {}),
        });
      } catch {
        // A network or server failure: the same outcome as a generic failure.
        result = { ok: false, reason: "generic" };
      }
      if (!result.ok) throw new DecisionFailure(result);
      return result;
    },
    onMutate: async ({ question, action, overrideNote }) => {
      clearError(question.questionId);
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<ReviewResult>(queryKey);
      // Snapshot only the target question: a rollback must not touch other questions.
      const previousQuestion =
        previous?.kind === "ok"
          ? previous.review.questions.find(
              (item) => item.questionId === question.questionId,
            )
          : undefined;
      if (previous?.kind === "ok") {
        const patched: ReviewResult = {
          kind: "ok",
          review: patchReviewDecision(
            previous.review,
            question.questionId,
            DECISION_OF[action],
            action === "approve" && overrideNote !== undefined,
          ),
        };
        queryClient.setQueryData(queryKey, patched);
      }
      return { previousQuestion };
    },
    onError: (error, { question }, context) => {
      // Restore only the decision fields of the target question. A poll can land while a decision
      // is in flight, so the rest of the row (versionId, content) may be newer than the snapshot.
      const current = queryClient.getQueryData<ReviewResult>(queryKey);
      const snapshot = context?.previousQuestion;
      if (current?.kind === "ok" && snapshot) {
        const restored: ReviewResult = {
          kind: "ok",
          review: {
            ...current.review,
            questions: current.review.questions.map((item) =>
              item.questionId === snapshot.questionId
                ? {
                    ...item,
                    decision: snapshot.decision,
                    override: snapshot.override,
                    rowVersion: snapshot.rowVersion,
                  }
                : item,
            ),
          },
        };
        queryClient.setQueryData(queryKey, restored);
      }
      const reason = error instanceof DecisionFailure ? error.failure.reason : "generic";
      setMessages((current) => ({
        ...current,
        [question.questionId]: t(REASON_KEY[reason]),
      }));
    },
    onSuccess: (result, { question }) => {
      // Take the server's row version and override flag over the optimistic guess.
      const current = queryClient.getQueryData<ReviewResult>(queryKey);
      if (current?.kind === "ok") {
        const synced: ReviewResult = {
          kind: "ok",
          review: {
            ...current.review,
            questions: current.review.questions.map((item) =>
              item.questionId === question.questionId
                ? {
                    ...item,
                    decision: result.decision,
                    override: result.override,
                    rowVersion: result.rowVersion,
                  }
                : item,
            ),
          },
        };
        queryClient.setQueryData(queryKey, synced);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });

  // Stable across renders (mutateAsync and the state setters are), so a memoized card does not
  // re-render when another card's decision changes the list.
  const { mutateAsync } = mutation;
  const decide = useCallback(
    async (
      question: ReviewQuestion,
      action: DecisionAction,
      overrideNote?: string,
    ): Promise<DecisionActionResult> => {
      const mark = (pending: boolean) => {
        setPendingQuestionIds((current) => {
          if (current.has(question.questionId) === pending) return current;
          const next = new Set(current);
          if (pending) next.add(question.questionId);
          else next.delete(question.questionId);
          return next;
        });
      };
      mark(true);
      try {
        return await mutateAsync({
          question,
          action,
          ...(overrideNote !== undefined ? { overrideNote } : {}),
        });
      } catch (error) {
        return error instanceof DecisionFailure
          ? error.failure
          : { ok: false, reason: "generic" };
      } finally {
        mark(false);
      }
    },
    [mutateAsync],
  );

  return {
    decide,
    pendingQuestionIds,
    isPending: (questionId: string): boolean => pendingQuestionIds.has(questionId),
    errorFor: (questionId: string): string | null => messages[questionId] ?? null,
  };
}
