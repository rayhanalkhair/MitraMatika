import { useTranslations } from "next-intl";
import { AlertTriangle, ArrowDown, ArrowUp, RefreshCw, Trash2 } from "lucide-react";
import { QuestionPicture } from "@/components/figure/QuestionPicture";
import { FigureView } from "@/components/figure/FigureView";
import { MathText } from "@/components/math/MathText";
import { ListSelect } from "@/components/ui/combobox";
import { StatusPill } from "@/components/ui/status-pill";
import { AnswerRuleLine } from "@/features/review/ui/bodies/answer-rule";
import {
  moveItemAction,
  removeItemAction,
  updateItemToLatestAction,
} from "../actions/edit-items";
import type { EditorItem } from "../service/editor-items";
import type { RunEditorAction } from "./use-editor-run";
import { control, iconButton, secondaryButton } from "./styles";
import { destructiveTextClass } from "@/components/ui/destructive";
import { cn } from "@/lib/utils";

/** The title input of a section: where focus goes when an item of it is removed. */
export const sectionTitleId = (sectionId: string) => `section-${sectionId}-title`;

/** The outline entry of an item: the approval panel links to it by number. */
export const itemAnchorId = (itemId: string) => `item-${itemId}`;

export const itemControlId = (itemId: string, control: "up" | "down" | "move") =>
  `item-${itemId}-${control}`;

/**
 * One question of the outline: its pinned content, what changed since it was pinned, and the
 * controls. The up and down buttons are always present (a keyboard and touch way to reorder); a
 * section select appears when there is more than one section. Everything is disabled while the
 * assessment is locked or an action runs.
 */
export function ItemRow({
  item,
  number,
  index,
  size,
  sections,
  locked,
  busy,
  run,
  canUp = index > 0,
  canDown = index < size - 1,
  onMoveTo,
}: {
  /** Told the section a question is sent to, before it goes. */
  onMoveTo?: (sectionId: string) => void;
  // Whether there is room to move: a question of a set moves with its set.
  canUp?: boolean;
  canDown?: boolean;
  item: EditorItem;
  /** 1-based position in the whole paper. */
  number: number;
  /** 0-based position in its section. */
  index: number;
  size: number;
  sections: { id: string; title: string }[];
  locked: boolean;
  busy: boolean;
  run: RunEditorAction;
}) {
  const t = useTranslations("assessments");
  const tr = useTranslations("review");
  const tTypes = useTranslations("generate.types");
  const off = locked || busy;
  const moved = (n: number) =>
    item.stimulus ? t("item.setMoved") : t("item.moved", { n });
  const id = (control: "up" | "down" | "move") => itemControlId(item.itemId, control);

  return (
    <li
      id={itemAnchorId(item.itemId)}
      // A link from the approval panel moves focus here.
      tabIndex={-1}
      aria-label={t("item.number", { n: number })}
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-card p-4 shadow-card"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-heading font-bold">{t("item.number", { n: number })}</span>
        <span className="text-sm text-muted-foreground">
          {tr(`difficulty.${item.difficulty}`)}
        </span>
        <span className="text-sm text-muted-foreground">
          {t("item.version", { no: item.versionNo })}
        </span>
        {item.shortAnswerMd !== null && (
          <span className="text-sm text-muted-foreground">{tTypes("short_answer")}</span>
        )}
        {item.complex && (
          <span className="text-sm text-muted-foreground">
            {tTypes("complex_choice")}
          </span>
        )}
        {item.essayAnswerMd !== undefined && (
          <span className="text-sm text-muted-foreground">{tTypes("essay")}</span>
        )}
        {item.matching && (
          <span className="text-sm text-muted-foreground">{tTypes("matching")}</span>
        )}
        {item.reason && (
          <span className="text-sm text-muted-foreground">{tTypes("two_tier")}</span>
        )}
        {item.correctLabel && (
          <span className="text-sm text-muted-foreground">
            {t("item.correct", { label: item.correctLabel })}
          </span>
        )}
        {item.newerVersionAvailable && (
          <StatusPill tone="warning">
            <RefreshCw aria-hidden="true" className="size-4" />
            {t("item.newer")}
          </StatusPill>
        )}
      </div>

      <MathText text={item.stemMd} className="block min-w-0 text-sm break-words" />
      {item.illustration && (
        <QuestionPicture picture={item.illustration} className="max-w-32" />
      )}
      {item.figure && <FigureView figure={item.figure} />}
      {item.shortAnswerMd !== null && (
        <div className="flex min-w-0 flex-col gap-1">
          <p className="min-w-0 text-sm break-words text-muted-foreground">
            <span className="font-semibold">{tr("answerLabel")}: </span>
            <MathText text={item.shortAnswerMd} />
          </p>
          <AnswerRuleLine {...item.answerRule} />
        </div>
      )}
      {item.complex && (
        <>
          <ul className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {item.complex.statements.map((statement) => (
              <li key={statement.label} className="min-w-0 break-words">
                <span className="font-semibold">{statement.label}. </span>
                <MathText text={statement.textMd} />
              </li>
            ))}
          </ul>
          <p className="min-w-0 text-sm break-words text-muted-foreground">
            <span className="font-semibold">{tr("answerLabel")}: </span>
            <MathText text={item.complex.answerMd} />
          </p>
        </>
      )}
      {item.matching && (
        <>
          {(["premises", "responses"] as const).map((side) => (
            <ul
              key={side}
              aria-label={tr(`matching.${side}`)}
              className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground"
            >
              {item.matching?.[side].map((entry) => (
                <li key={entry.label} className="min-w-0 break-words">
                  <span className="font-semibold">{entry.label}. </span>
                  <MathText text={entry.textMd} />
                </li>
              ))}
            </ul>
          ))}
          <p className="min-w-0 text-sm break-words text-muted-foreground">
            <span className="font-semibold">{tr("answerLabel")}: </span>
            <MathText text={item.matching.answerMd} />
          </p>
        </>
      )}
      {item.options.length > 0 && (
        <ol className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-1 text-sm text-muted-foreground sm:grid-cols-2">
          {item.options.map((option) => (
            <li key={option.label} className="min-w-0 break-words">
              <span className="font-semibold">{option.label}. </span>
              <MathText text={option.textMd} />
            </li>
          ))}
        </ol>
      )}

      {item.essayAnswerMd !== undefined && (
        <div className="flex min-w-0 flex-col gap-1">
          <p className="min-w-0 text-sm break-words text-muted-foreground">
            <span className="font-semibold">{tr("essay.modelAnswer")}: </span>
            <MathText text={item.essayAnswerMd} />
          </p>
          <AnswerRuleLine {...item.answerRule} />
        </div>
      )}
      {item.reason && (
        <>
          <p className="text-sm font-semibold text-muted-foreground">
            {tr("twoTier.reason")}: {item.reason.correctLabel}
          </p>
          <ol className="flex min-w-0 flex-col gap-1 text-sm text-muted-foreground">
            {item.reason.options.map((option) => (
              <li key={option.label} className="min-w-0 break-words">
                <span className="font-semibold">{option.label}. </span>
                <MathText text={option.textMd} />
              </li>
            ))}
          </ol>
        </>
      )}

      {item.state === "trashed" && (
        <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm text-destructive-foreground">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("item.trashed")}
        </p>
      )}
      {item.state === "pending" && (
        <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("item.pending")}
        </p>
      )}
      {item.state === "unbanked" && (
        <p className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm text-warning-foreground">
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {t("item.unbanked")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          id={id("up")}
          aria-label={t("item.moveUp", { n: number })}
          disabled={off || !canUp}
          onClick={() => {
            run(
              () =>
                moveItemAction({
                  itemId: item.itemId,
                  toSectionId: item.sectionId,
                  toIndex: index - 1,
                }),
              { done: moved(number - 1), focus: [id("up"), id("down")] },
            );
          }}
          className={iconButton}
        >
          <ArrowUp aria-hidden="true" className="size-5" />
        </button>
        <button
          type="button"
          id={id("down")}
          aria-label={t("item.moveDown", { n: number })}
          disabled={off || !canDown}
          onClick={() => {
            run(
              () =>
                moveItemAction({
                  itemId: item.itemId,
                  toSectionId: item.sectionId,
                  toIndex: index + 1,
                }),
              { done: moved(number + 1), focus: [id("down"), id("up")] },
            );
          }}
          className={iconButton}
        >
          <ArrowDown aria-hidden="true" className="size-5" />
        </button>
        {sections.length > 1 && (
          <ListSelect
            id={id("move")}
            aria-label={t("item.moveTo", { n: number })}
            value={item.sectionId}
            disabled={off}
            onValueChange={(toSectionId) => {
              if (toSectionId === item.sectionId) return;
              onMoveTo?.(toSectionId);
              run(
                () =>
                  moveItemAction({
                    itemId: item.itemId,
                    toSectionId,
                    // Past the end: the server puts it last.
                    toIndex: Number.MAX_SAFE_INTEGER,
                  }),
                {
                  done: moved(number),
                  focus: [id("move"), id("up"), id("down")],
                },
              );
            }}
            options={sections.map((section) => ({
              value: section.id,
              label: section.title,
            }))}
            className={`${control} w-auto max-w-56`}
          />
        )}
        {item.canUpdate && (
          <button
            type="button"
            disabled={off}
            aria-label={t("item.updateLatest", { n: number })}
            onClick={() => {
              run(() => updateItemToLatestAction({ itemId: item.itemId }), {
                done: (result) =>
                  result.changed === true
                    ? t("item.updatedNote")
                    : t("item.alreadyLatest"),
                focus: [id("up"), id("down")],
              });
            }}
            className={secondaryButton}
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            {t("item.updateLatest", { n: number })}
          </button>
        )}
        <button
          type="button"
          disabled={off}
          aria-label={t("item.remove", { n: number })}
          onClick={() => {
            // The row goes away: the keyboard moves to the title of its section.
            run(() => removeItemAction({ itemId: item.itemId }), {
              done: t("item.removedNote"),
              focus: [sectionTitleId(item.sectionId)],
            });
          }}
          className={cn(iconButton, "ml-auto", destructiveTextClass)}
        >
          <Trash2 aria-hidden="true" className="size-5" />
        </button>
      </div>
    </li>
  );
}
