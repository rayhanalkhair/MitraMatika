import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState, type SubmitEvent } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { removeSectionAction, renameSectionAction } from "../actions/edit-sections";
import { ASSESSMENT_LIMITS } from "../schema/assessment";
import type { EditorSection } from "../service/editor-items";
import { ItemRow, sectionTitleId } from "./ItemRow";
import { Collapse } from "@/components/ui/collapse";
import { StimulusBox } from "@/components/stimulus/StimulusBox";
import { control, iconButton, linkButton, secondaryButton } from "./styles";
import type { RunEditorAction } from "./use-editor-run";
import { destructiveTextClass } from "@/components/ui/destructive";
import { cn } from "@/lib/utils";

// The questions of one stimulus set go together; every other question is a block of its own.
function setRuns(items: EditorSection["items"]) {
  const blocks: {
    start: number;
    entries: { item: EditorSection["items"][number]; index: number }[];
  }[] = [];
  items.forEach((item, index) => {
    const last = blocks.at(-1);
    const id = item.stimulus?.id;
    if (last && id !== undefined && last.entries[0].item.stimulus?.id === id) {
      last.entries.push({ item, index });
    } else blocks.push({ start: index, entries: [{ item, index }] });
  });
  return blocks;
}

/** The way back from the picker. */
export const addLinkId = (sectionId: string) => `add-to-${sectionId}`;

/**
 * One section of the outline: its title (renamed in place), its items in order and the way to add
 * questions to it. `firstNumber` is the paper number of its first question.
 */
export function SectionEditor({
  section,
  sections,
  firstNumber,
  addHref,
  open,
  onToggle,
  onMoveTo,
  locked,
  busy,
  run,
  onUnsavedChange,
}: {
  section: EditorSection;
  sections: { id: string; title: string }[];
  firstNumber: number;
  /** The editor with the picker open on this section. */
  addHref: string;
  open: boolean;
  onToggle: () => void;
  onMoveTo: (sectionId: string) => void;
  locked: boolean;
  busy: boolean;
  run: RunEditorAction;
  onUnsavedChange: (sectionId: string, unsaved: boolean) => void;
}) {
  const t = useTranslations("assessments");
  const [title, setTitle] = useState(section.title);
  const [syncedTitle, setSyncedTitle] = useState(section.title);
  // A title saved (or changed in another tab) arrives from the server: show it.
  if (syncedTitle !== section.title) {
    setSyncedTitle(section.title);
    setTitle(section.title);
  }
  const unsaved = title.trim() !== section.title;
  useEffect(() => {
    onUnsavedChange(section.id, unsaved);
    // A removed section takes its typed title with it.
    return () => {
      onUnsavedChange(section.id, false);
    };
  }, [section.id, unsaved, onUnsavedChange]);
  const off = locked || busy;
  const tStimulus = useTranslations("review.stimulus");
  const blocks = setRuns(section.items);
  const onlySection = sections.length === 1;
  const bodyId = `section-${section.id}-body`;

  function rename(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    run(() => renameSectionAction({ sectionId: section.id, title }), {
      done: t("section.renamed"),
      focus: [sectionTitleId(section.id)],
    });
  }

  return (
    <section
      aria-label={section.title}
      className="flex min-w-0 flex-col gap-3 rounded-lg border bg-muted/40 p-4"
    >
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={t("section.toggle", { title: section.title })}
          onClick={onToggle}
          className={iconButton}
        >
          <ChevronRight
            aria-hidden="true"
            className={cn("motion-arrow size-5", open && "rotate-90")}
          />
        </button>
        {/* On a phone the title takes a row of its own, under the two buttons. */}
        <form
          onSubmit={rename}
          className="order-last flex w-full min-w-0 flex-wrap items-end gap-2 lg:order-none lg:w-auto lg:flex-1"
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1">
            <label
              htmlFor={sectionTitleId(section.id)}
              className="font-heading text-sm font-semibold"
            >
              {t("section.titleLabel")}
            </label>
            <input
              id={sectionTitleId(section.id)}
              value={title}
              maxLength={ASSESSMENT_LIMITS.sectionTitle}
              disabled={off}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
              className={control}
            />
          </div>
          <button
            type="submit"
            disabled={off || title.trim() === "" || !unsaved}
            className={secondaryButton}
          >
            {t("section.rename")}
          </button>
        </form>
        <button
          type="button"
          disabled={off || onlySection}
          aria-label={t("section.removeNamed", { title: section.title })}
          title={t("section.removeHint")}
          onClick={() => {
            // The section goes away: the keyboard moves to the outline heading.
            run(() => removeSectionAction({ sectionId: section.id }), {
              done: t("section.removed"),
              focus: ["editor-outline"],
            });
          }}
          className={cn(iconButton, "ml-auto lg:ml-0", destructiveTextClass)}
        >
          <Trash2 aria-hidden="true" className="size-5" />
        </button>
      </div>

      <Collapse open={!open} unmount className="[--collapse-gap:0.75rem]">
        <p className="text-sm text-muted-foreground">
          {t("list.itemCount", { count: section.items.length })}
        </p>
      </Collapse>
      <Collapse id={bodyId} open={open} className="[--collapse-gap:0.75rem]">
        <div className="flex flex-col gap-3">
          {section.items.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              {t("section.empty")}
            </p>
          ) : (
            <ol className="flex min-w-0 flex-col gap-3">
              {blocks.map((block) => {
                const rows = block.entries.map(({ item, index }) => (
                  <ItemRow
                    key={item.itemId}
                    item={item}
                    number={firstNumber + index}
                    index={index}
                    size={section.items.length}
                    canUp={block.start > 0}
                    canDown={block.start + block.entries.length < section.items.length}
                    sections={sections}
                    locked={locked}
                    busy={busy}
                    run={run}
                    onMoveTo={onMoveTo}
                  />
                ));
                const { stimulus } = block.entries[0].item;
                if (!stimulus) return rows;
                return (
                  <li
                    key={block.entries[0].item.itemId}
                    className="flex min-w-0 flex-col gap-3 rounded-lg border border-primary/30 p-2"
                  >
                    <StimulusBox
                      label={tStimulus("label")}
                      bodyMd={stimulus.bodyMd}
                      figure={stimulus.figure}
                    />
                    <ol className="flex min-w-0 flex-col gap-3">{rows}</ol>
                  </li>
                );
              })}
            </ol>
          )}

          {!locked && (
            <Link
              id={addLinkId(section.id)}
              href={addHref}
              scroll={false}
              className={linkButton}
            >
              <Plus aria-hidden="true" className="size-4" />
              {t("section.addQuestions")}
            </Link>
          )}
        </div>
      </Collapse>
    </section>
  );
}
