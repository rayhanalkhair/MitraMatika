"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Collapse } from "@/components/ui/collapse";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { ChevronDown, Pencil } from "lucide-react";
import { QuestionPicture } from "@/components/figure/QuestionPicture";
import { FigureView } from "@/components/figure/FigureView";
import { MathText } from "@/components/math/MathText";
import { StimulusBox } from "@/components/stimulus/StimulusBox";
import type { DecisionAction } from "@/features/review/service/decision";
import type { ReviewQuestion } from "@/features/review/service/review";
import { matchType } from "@/lib/match-type";
import { AnswerRuleLine } from "./bodies/answer-rule";
import { ComplexMistakes, ComplexStatements } from "./bodies/complex-choice";
import { EssayBlank, EssayKeyPoints } from "./bodies/essay";
import { MatchingColumns } from "./bodies/matching";
import { McMistakes, McOptions } from "./bodies/mc";
import { ShortAnswerAccepted, ShortAnswerBlank } from "./bodies/short-answer";
import { TwoTierMistakes, TwoTierOptions } from "./bodies/two-tier";
import { CardMenu, type PictureAction } from "./CardMenu";
import { DecisionBar } from "./DecisionBar";
import { MaterialSource } from "./MaterialSource";
import { displayStatus, type JobState } from "./status-meta";
import { VerificationBadge } from "./VerificationBadge";
import { VerificationSheet } from "./VerificationSheet";

/**
 * One question. Folded, it shows the stem and the body by type; the key, the answer, the
 * explanation, the mistake notes and the steps render only once "Kunci dan pembahasan" is opened
 * (design 2.2 and 4: KaTeX is the main cost of a long list). One row of actions; the rarer ones sit
 * in the "..." menu.
 */
export function QuestionCard({
  number,
  question,
  jobState,
  onDecide,
  pending = false,
  error = null,
  readOnly = false,
  heading,
  editHref,
  regenerate,
  footer,
  inSet = false,
  pictureActions,
  pictureStatus,
}: {
  // What is happening with the picture: shown on an open card and on a saved, collapsed one.
  pictureStatus?: ReactNode;
  // Add, replace or remove the decorative picture, in the "..." menu.
  pictureActions?: PictureAction[];
  number: number;
  question: ReviewQuestion;
  jobState: JobState;
  onDecide?: (action: DecisionAction, overrideNote?: string) => void;
  pending?: boolean;
  error?: string | null;
  // The bank detail: the saved version without any decision control, the key open.
  readOnly?: boolean;
  // Replaces "Soal n" (the bank detail has no position in a list). The page title is the h1, so
  // the card title is an h2 there; in the review list it stays an h3 under the section h2.
  heading?: string;
  // Where the edit page for this question is; no "Ubah soal" without it.
  editHref?: string;
  // The "Buat ulang" button: in the action row, beside "Ubah soal" on a read-only card.
  regenerate?: ReactNode;
  // Rendered last inside the card (the regenerate form and its progress).
  footer?: ReactNode;
  // The card sits under its set's stimulus, which it then does not repeat.
  inSet?: boolean;
}) {
  const t = useTranslations("review");
  const tTypes = useTranslations("generate.types");
  const tEdit = useTranslations("review.edit");
  const status = displayStatus(question.verification, jobState);
  const Heading = readOnly ? "h2" : "h3";
  const headingId = `question-${question.questionId}-heading`;
  const foldId = useId();
  const [open, setOpen] = useState(readOnly);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const decisions = !readOnly && onDecide !== undefined;
  // A decided (or saved) card shrinks to one line with its undo (design 2.2), so the list shows
  // what is left to do.
  const collapsed = decisions && (question.decision !== "draft" || question.banked);

  const meta = [
    tTypes(question.type),
    ...(question.type === "short_answer" && question.hitungan
      ? [t("shortAnswer.hitungan")]
      : []),
    ...(question.type === "complex_choice"
      ? [t(`complexChoice.variant.${question.variant}`)]
      : []),
    ...(readOnly ? [t(`difficulty.${question.difficulty}`)] : []),
    ...(question.level ? [question.level.toUpperCase()] : []),
  ].join(" · ");

  // The bank detail keeps "Ubah soal" in view: there it is a main action, not a rare one.
  const menu = (
    <CardMenu
      questionNumber={number}
      editHref={decisions ? editHref : undefined}
      onShowDetails={() => {
        setDetailsOpen(true);
      }}
      triggerRef={menuTriggerRef}
      pictureActions={pictureActions}
    />
  );

  return (
    <article
      aria-labelledby={headingId}
      data-decision={question.decision}
      data-collapsed={collapsed}
      className={`flex min-w-0 rounded-lg border border-l-4 shadow-card ${
        collapsed
          ? "flex-row flex-wrap items-center justify-between gap-2 px-4 py-2"
          : "flex-col gap-3 p-4 sm:p-5"
      } ${
        question.decision === "rejected"
          ? "border-l-destructive bg-muted"
          : question.decision === "approved"
            ? "border-l-success bg-card"
            : "border-l-transparent bg-card"
      }`}
    >
      <div
        data-slot="question-header"
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <Heading id={headingId} className="font-heading text-lg font-bold">
            {heading ?? t("questionHeading", { number: String(number) })}
          </Heading>
          {!collapsed && <span className="text-sm text-muted-foreground">{meta}</span>}
        </div>
        {!collapsed && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <VerificationBadge status={status} variant="card" />
            {!decisions && (
              <div className="flex items-center gap-2">
                {editHref && (
                  <Link
                    href={editHref}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:underline"
                  >
                    <Pencil aria-hidden="true" className="size-4" />
                    {tEdit("action")}
                  </Link>
                )}
                {regenerate}
                {menu}
              </div>
            )}
          </div>
        )}
      </div>

      {!collapsed && (
        <>
          {!inSet && question.stimulus && (
            <StimulusBox
              label={t("stimulus.label")}
              bodyMd={question.stimulus.bodyMd}
              figure={question.stimulus.figure}
            />
          )}
          <MathText text={question.stemMd} className="block min-w-0 break-words" />
          {question.illustration && (
            <QuestionPicture picture={question.illustration} className="max-w-60" />
          )}
          {question.pictureRemoved && (
            <p className="text-sm text-muted-foreground">{t("picture.storyChanged")}</p>
          )}
          {/* Where the picture appears, so "Sedang menggambar" is in view after the menu. */}
          {pictureStatus}
          {question.figure && <FigureView figure={question.figure} />}
          <MaterialSource sources={question.sources} />

          {matchType(question, {
            multiple_choice: (mc) => <McOptions question={mc} showKey={open} />,
            short_answer: (short) => <ShortAnswerBlank question={short} />,
            complex_choice: (complex) => (
              <ComplexStatements question={complex} showKey={open} />
            ),
            essay: () => <EssayBlank />,
            matching: (matching) => <MatchingColumns question={matching} />,
            two_tier: (tiers) => <TwoTierOptions question={tiers} showKey={open} />,
          })}

          <div className="flex min-w-0 flex-col">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={foldId}
              onClick={() => {
                setOpen((value) => !value);
              }}
              className="flex min-h-11 items-center justify-between gap-2 text-left text-sm font-semibold text-primary"
            >
              {t("keyFold")}
              <ChevronDown
                aria-hidden="true"
                className={`motion-arrow size-4 shrink-0 ${open ? "rotate-180" : ""}`}
              />
            </button>
            <Collapse id={foldId} open={open} unmount>
              <div className="flex min-w-0 flex-col gap-3 pt-1">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-medium text-muted-foreground">
                    {question.type === "essay"
                      ? t("essay.modelAnswer")
                      : t("answerLabel")}
                  </p>
                  <MathText
                    text={question.answerDisplayMd}
                    className="block min-w-0 break-words"
                  />
                  {(question.type === "short_answer" || question.type === "essay") && (
                    <AnswerRuleLine rules={question.answerRules} unit={question.unit} />
                  )}
                </div>
                {question.explanationMd && (
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-sm font-medium text-muted-foreground">
                      {t("explanationLabel")}
                    </p>
                    <MathText
                      text={question.explanationMd}
                      className="block min-w-0 break-words"
                    />
                  </div>
                )}
                {matchType(question, {
                  multiple_choice: (mc) => <McMistakes question={mc} inline />,
                  short_answer: (short) => <ShortAnswerAccepted question={short} />,
                  complex_choice: (complex) => (
                    <ComplexMistakes question={complex} inline />
                  ),
                  essay: (essay) => <EssayKeyPoints question={essay} />,
                  // The pairs are the answer above.
                  matching: () => null,
                  two_tier: (tiers) => <TwoTierMistakes question={tiers} inline />,
                })}
                {question.steps.length > 0 && (
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-sm font-medium text-muted-foreground">
                      {t("stepsHeading")}
                    </p>
                    <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
                      {question.steps.map((step, index) => (
                        <li key={index} className="min-w-0 break-words">
                          <MathText text={step} />
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </Collapse>
          </div>
        </>
      )}

      {decisions && (
        <DecisionBar
          question={question}
          displayStatus={status}
          jobState={jobState}
          onDecide={onDecide}
          error={error}
          pending={pending}
          regenerate={regenerate}
          menu={menu}
          compact={collapsed}
        />
      )}
      {!collapsed && footer}
      {collapsed && question.banked && question.pictureRemoved && (
        <p className="w-full text-sm text-muted-foreground">
          {t("picture.storyChanged")}
        </p>
      )}
      {collapsed && question.banked && pictureStatus && (
        <div className="w-full">{pictureStatus}</div>
      )}
      <VerificationSheet
        questionNumber={number}
        verification={question.verification}
        status={status}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        returnFocus={menuTriggerRef}
      />
    </article>
  );
}
