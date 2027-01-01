// A client component through its only importer, RegenerateControl.
import { useId } from "react";
import { useTranslations } from "next-intl";
import { Undo2 } from "lucide-react";
import { FigureView } from "@/components/figure/FigureView";
import { MathText } from "@/components/math/MathText";
import { StimulusBox } from "@/components/stimulus/StimulusBox";
import { matchType } from "@/lib/match-type";
import type { ReviewQuestion } from "../service/review";
import { AnswerRuleLine } from "./bodies/answer-rule";
import { ComplexStatements } from "./bodies/complex-choice";
import { EssayKeyPoints } from "./bodies/essay";
import { MatchingColumns } from "./bodies/matching";
import { McOptions } from "./bodies/mc";
import { ShortAnswerAccepted } from "./bodies/short-answer";
import { TwoTierOptions } from "./bodies/two-tier";

const BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

const hasRule = (version: ReviewQuestion) =>
  (version.type === "short_answer" || version.type === "essay") &&
  version.answerRules !== undefined;

export function VersionColumn({
  label,
  version,
  tone,
  sayNoRule,
}: {
  label: string;
  version: ReviewQuestion;
  tone: "old" | "new";
  sayNoRule?: boolean;
}) {
  const t = useTranslations("review");
  const labelId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      className={`flex min-w-0 flex-col gap-3 rounded-lg border p-3 ${
        tone === "new" ? "border-primary/40 bg-card" : "bg-muted"
      }`}
    >
      <p id={labelId} className="text-sm font-semibold text-muted-foreground">
        {label}
      </p>
      {version.stimulus && (
        <StimulusBox
          label={t("stimulus.label")}
          bodyMd={version.stimulus.bodyMd}
          figure={version.stimulus.figure}
        />
      )}
      {version.stimulusReplaced && (
        <p className="text-sm font-medium">{t("stimulus.kept")}</p>
      )}
      <MathText text={version.stemMd} className="block min-w-0 break-words" />
      {version.figure && <FigureView figure={version.figure} />}
      {matchType(version, {
        multiple_choice: (mc) => <McOptions question={mc} compact />,
        short_answer: (short) => <ShortAnswerAccepted question={short} />,
        complex_choice: (complex) => <ComplexStatements question={complex} compact />,
        essay: (essay) => <EssayKeyPoints question={essay} />,
        matching: (matching) => <MatchingColumns question={matching} compact />,
        two_tier: (tiers) => <TwoTierOptions question={tiers} compact />,
      })}
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-sm">
          <span className="font-medium text-muted-foreground">
            {version.type === "essay" ? t("essay.modelAnswer") : t("answerLabel")}:{" "}
          </span>
          <MathText text={version.answerDisplayMd} />
          {version.type === "short_answer" && version.unit && (
            <span className="text-muted-foreground"> ({version.unit})</span>
          )}
        </p>
        {(version.type === "short_answer" || version.type === "essay") && (
          <AnswerRuleLine
            rules={version.answerRules}
            unit={version.unit}
            sayNone={sayNoRule}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The version before a regeneration next to the new one. Keeping the new version is the default
 * (first action, and nothing changes without a click); restoring copies the old one into a new
 * version.
 */
export function VersionCompare({
  previous,
  current,
  onKeep,
  onRestore,
  restoring,
  headingLevel = 4,
}: {
  // One level under the card the comparison sits in (a review card is an h3, the bank detail's an h2).
  headingLevel?: 3 | 4;
  previous: ReviewQuestion;
  current: ReviewQuestion;
  onKeep: () => void;
  onRestore: () => void;
  restoring: boolean;
}) {
  const t = useTranslations("review.regenerate.compare");
  const headingId = useId();
  const Heading = headingLevel === 3 ? "h3" : "h4";
  const sayNoRule = hasRule(previous) || hasRule(current);
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-primary/30 bg-accent/40 p-3 sm:p-4"
    >
      <Heading id={headingId} className="font-heading text-base font-semibold">
        {t("heading")}
      </Heading>
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <VersionColumn
          label={t("previous", { number: String(previous.versionNo) })}
          version={previous}
          tone="old"
          sayNoRule={sayNoRule}
        />
        <VersionColumn
          label={t("new", { number: String(current.versionNo) })}
          version={current}
          tone="new"
          sayNoRule={sayNoRule}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onKeep}
          disabled={restoring}
          className={`${BUTTON} bg-primary text-primary-foreground hover:bg-primary-hover`}
        >
          {t("keep")}
        </button>
        <button
          type="button"
          onClick={onRestore}
          disabled={restoring}
          className={`${BUTTON} border border-input bg-card text-foreground hover:bg-secondary`}
        >
          <Undo2 aria-hidden="true" className="size-4" />
          {restoring ? t("restoring") : t("restore")}
        </button>
      </div>
    </section>
  );
}
