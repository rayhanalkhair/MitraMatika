"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";
import { ArrowLeft, Eye, Lock, Plus, Sparkles } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { StatusPill } from "@/components/ui/status-pill";
import { TabLinks } from "@/components/ui/tab-links";
import type { BankList, BankQuery } from "@/features/bank";
import { TrashAssessmentButton } from "@/features/trash/ui/TrashAssessmentButton";
import { addSectionAction } from "../actions/edit-sections";
import { ASSESSMENT_LIMITS } from "../schema/assessment";
import type { ApprovalState } from "../service/approval";
import type { AssessmentEditorView } from "../service/assessments";
import type { BankedSinceItem } from "../service/picker";
import { ApprovalPanel, blockers } from "./ApprovalPanel";
import { AssessmentForm, type TemplateOption } from "./AssessmentForm";
import { editorHref, EDITOR_TABS, type EditorTab } from "./editor-href";
import { ItemPicker } from "./ItemPicker";
import { itemAnchorId, sectionTitleId } from "./ItemRow";
import { MoreMenu } from "./MoreMenu";
import { NewlyBanked } from "./NewlyBanked";
import { ScoringPanel } from "./ScoringPanel";
import { addLinkId, SectionEditor } from "./SectionEditor";
import { control, linkButton, secondaryButton } from "./styles";
import { useEditorRun } from "./use-editor-run";

export interface PickerData {
  sectionId: string;
  query: BankQuery;
  list: BankList;
  added: string[];
  pending: string[];
}

const PICKER_RESULT_ID = "picker-result";
/**
 * The editor (a client island under the server page): the head, and one tab each for the
 * questions, the details, the scoring and the approval with its exports. The picker is a dialog
 * over the questions. Every change goes through a Server Action and then refreshes the page; the
 * result is announced in a live region. While the assessment is approved everything is read-only.
 */
export function AssessmentEditor({
  view,
  tab,
  since,
  templates,
  generateHref,
  picker,
  offered,
  approval,
  children,
}: {
  view: AssessmentEditorView;
  tab: EditorTab;
  /** The time the teacher left for Buat Soal: the links keep it, and with it the offer. */
  since?: string;
  templates: TemplateOption[];
  /** The link to /generate that comes back to this editor. */
  generateHref: string;
  picker: PickerData | null;
  offered: BankedSinceItem[];
  /** What blocks approval now, the hash of what the page shows, and the stored approval. */
  approval: ApprovalState;
  /** Shown after the approval panel (the export panel). */
  children?: ReactNode;
}) {
  const t = useTranslations("assessments");
  const tNav = useTranslations("nav");
  const tApproval = useTranslations("assessments.approval");
  const router = useRouter();
  const { assessment, sections } = view;
  const { pending, notice, problem, focusIds, focusOn, clearFocus, run } = useEditorRun();
  const locked = assessment.status === "approved";
  const basePath = `/assessment-builder/${assessment.id}`;
  const tabHref = (to: EditorTab) => editorHref(basePath, { tab: to, since });
  const outline = sections.map(({ id, title }) => ({ id, title }));
  const itemCount = sections.reduce((sum, section) => sum + section.items.length, 0);
  const scored = sections
    .flatMap((section) => section.items)
    .map((item, index) => ({
      itemId: item.itemId,
      number: index + 1,
      points: item.points,
    }));
  const addId = useId();
  const [newTitle, setNewTitle] = useState("");
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  // Which forms hold something typed and not saved: every tab keeps its input while hidden.
  const [dirty, setDirty] = useState<ReadonlySet<string>>(new Set());
  const report = useCallback((key: string, unsaved: boolean) => {
    setDirty((current) => {
      if (current.has(key) === unsaved) return current;
      const next = new Set(current);
      if (unsaved) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const reportDetails = useCallback(
    (unsaved: boolean) => {
      report("details", unsaved);
    },
    [report],
  );
  const reportScoring = useCallback(
    (unsaved: boolean) => {
      report("scoring", unsaved);
    },
    [report],
  );
  const reportSection = useCallback(
    (sectionId: string, unsaved: boolean) => {
      report(`section:${sectionId}`, unsaved);
    },
    [report],
  );
  const unsavedIn: Record<EditorTab, boolean> = {
    questions:
      newTitle.trim() !== "" || [...dirty].some((key) => key.startsWith("section:")),
    details: dirty.has("details"),
    scoring: dirty.has("scoring"),
    approval: false,
  };
  const unsaved = locked ? [] : EDITOR_TABS.filter((name) => unsavedIn[name]);

  function openSection(sectionId: string) {
    setClosed((current) => new Set([...current].filter((id) => id !== sectionId)));
  }

  function toggleSection(sectionId: string) {
    if (closed.has(sectionId)) openSection(sectionId);
    else setClosed(new Set([...closed, sectionId]));
  }

  // From a blocker to what fixes it: the link changes the tab, then focus lands there.
  function jump(elementId: string) {
    const section = sections.find((s) =>
      s.items.some((item) => itemAnchorId(item.itemId) === elementId),
    );
    if (section) openSection(section.id);
    focusOn([elementId]);
  }

  // After a refresh (or a refusal), put the keyboard back where it was: the first of the named
  // controls that exists and is enabled. The pressed button is disabled while the action runs and
  // may be gone afterwards, so without this focus would fall back to the page.
  useEffect(() => {
    if (pending || focusIds.length === 0) return;
    for (const id of focusIds) {
      const element = document.getElementById(id);
      if (!element || (element as HTMLButtonElement).disabled) continue;
      // Not yet shown (another tab), or under the open picker.
      if (element.closest("[hidden]")) continue;
      if (picker && !element.closest('[role="dialog"]')) continue;
      element.focus();
      clearFocus();
      return;
    }
  }, [sections, pending, focusIds, clearFocus, tab, picker]);

  function closePicker() {
    if (!picker) return;
    focusOn([addLinkId(picker.sectionId)]);
    router.push(editorHref(basePath, { since }), { scroll: false });
  }

  function addSection(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    run(() => addSectionAction({ assessmentId: assessment.id, title: newTitle }), {
      done: t("section.added"),
      // The new section's title is where the teacher goes on to type.
      focus: (result) => [sectionTitleId(String(result.id)), addId],
      // A refused add keeps the typed title.
      onSuccess: () => {
        setNewTitle("");
      },
    });
  }

  // The row version the teacher's last details save started from. The server's reply and the
  // refreshed page arrive in one render, which remounts the form before it could report back, so
  // the editor shows "saved" once the page carries a newer version than the one submitted. A
  // refused save does not change the version: the form stays mounted and shows its own error.
  const [submittedFrom, setSubmittedFrom] = useState<number | null>(null);
  const existingDetails = {
    title: assessment.title,
    kind: assessment.kind,
    grade: assessment.grade,
    templateId: assessment.templateId,
    examDate: assessment.examDate,
    durationMinutes: assessment.durationMinutes,
    instructions: assessment.instructions,
  };

  // Always mounted where it is shown: the result of a change is announced when it appears.
  const feedback = (statusId?: string) => (
    <>
      <div
        id={statusId}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="text-sm font-medium text-success-foreground empty:sr-only"
      >
        {notice}
      </div>
      {problem && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive-soft p-3 text-sm font-medium text-destructive-foreground"
        >
          {problem}
        </p>
      )}
    </>
  );
  const pickedSection = sections.find((s) => s.id === picker?.sectionId);

  return (
    <div className="flex min-w-0 flex-col">
      <Link href="/assessment-builder" className={`${linkButton} self-start`}>
        <ArrowLeft aria-hidden="true" className="size-4" />
        {t("editor.back")}
      </Link>
      {/* Not the shared page header: its right side does not wrap, and this one is too wide. */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="font-heading text-sm font-semibold text-primary">
            {tNav("penyusunAsesmen")}
          </p>
          <h1 className="font-heading text-2xl font-bold break-words text-foreground md:text-3xl">
            {assessment.title}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <StatusPill tone={locked ? "success" : "neutral"}>
              {locked && <Lock aria-hidden="true" className="size-4" />}
              {t(`list.status.${assessment.status}`)}
            </StatusPill>
            <span className="text-sm text-muted-foreground">
              {t("editor.total", { count: itemCount, sections: sections.length })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link href={`${basePath}/preview`} className={secondaryButton}>
            <Eye aria-hidden="true" className="size-4" />
            {t("editor.preview")}
          </Link>
          <MoreMenu label={t("editor.more")}>
            <TrashAssessmentButton
              assessmentId={assessment.id}
              title={assessment.title}
              afterTrash="/assessment-builder"
            />
          </MoreMenu>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <TabLinks
          label={t("editor.tabsLabel")}
          tabs={EDITOR_TABS.map((name) => ({
            href: tabHref(name),
            label: t(`editor.tabs.${name}`),
            current: name === tab,
            mark: unsaved.includes(name) ? t("editor.unsaved") : undefined,
            badge:
              name === "approval" && !locked
                ? blockers(approval.problems, tApproval).length
                : undefined,
          }))}
        />

        {!picker && feedback()}
        {locked && (
          <p className="flex items-start gap-2 rounded-lg border border-success/30 bg-success-soft p-3 text-sm text-success-foreground">
            <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {t("editor.locked")}
          </p>
        )}

        {/* Every tab stays mounted: what was typed and not saved is still there on return. */}
        <div hidden={tab !== "questions"} className="min-w-0">
          <div className="flex min-w-0 flex-col gap-6">
            {!locked && (
              <NewlyBanked
                assessmentId={assessment.id}
                basePath={basePath}
                offered={offered}
                sections={outline}
                locked={locked}
                busy={pending}
                run={run}
              />
            )}
            <section
              aria-labelledby="editor-outline"
              className="flex min-w-0 flex-col gap-4"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2
                    id="editor-outline"
                    tabIndex={-1}
                    className="font-heading text-lg font-bold"
                  >
                    {t("editor.outline")}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {t("editor.outlineHint")}
                  </p>
                </div>
                {!locked && (
                  <Link href={generateHref} className={secondaryButton}>
                    <Sparkles aria-hidden="true" className="size-4" />
                    {t("create.link")}
                  </Link>
                )}
              </div>
              {!locked && (
                <p className="text-sm text-muted-foreground">{t("create.hint")}</p>
              )}

              {sections.map((section, index) => (
                <SectionEditor
                  key={section.id}
                  section={section}
                  sections={outline}
                  firstNumber={
                    1 +
                    sections
                      .slice(0, index)
                      .reduce((sum, earlier) => sum + earlier.items.length, 0)
                  }
                  addHref={editorHref(basePath, { pick: section.id, since })}
                  open={!closed.has(section.id)}
                  onToggle={() => {
                    toggleSection(section.id);
                  }}
                  onMoveTo={openSection}
                  locked={locked}
                  busy={pending}
                  run={run}
                  onUnsavedChange={reportSection}
                />
              ))}

              {!locked && (
                <form onSubmit={addSection} className="flex flex-wrap items-end gap-2">
                  <div className="flex min-w-48 flex-1 flex-col gap-1">
                    <label htmlFor={addId} className="font-heading text-sm font-semibold">
                      {t("section.addLabel")}
                    </label>
                    <input
                      id={addId}
                      value={newTitle}
                      maxLength={ASSESSMENT_LIMITS.sectionTitle}
                      placeholder={t("section.addPlaceholder")}
                      disabled={pending}
                      onChange={(event) => {
                        setNewTitle(event.target.value);
                      }}
                      className={control}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={pending || newTitle.trim() === ""}
                    className={secondaryButton}
                  >
                    <Plus aria-hidden="true" className="size-4" />
                    {t("section.add")}
                  </button>
                </form>
              )}
            </section>
          </div>
        </div>

        <div hidden={tab !== "details"} className="min-w-0">
          <section
            aria-labelledby="editor-details"
            className="min-w-0 rounded-lg border bg-card p-5 shadow-card"
          >
            <h2 id="editor-details" tabIndex={-1} className="sr-only">
              {t("editor.details")}
            </h2>
            <AssessmentForm
              // A newer row version remounts the form on the server's values, so a later save
              // cannot write stale fields over a change made elsewhere. The "saved" notice lives
              // here, not in the form, so the remount after the teacher's own save keeps it.
              key={assessment.rowVersion}
              savedNotice={
                submittedFrom !== null && assessment.rowVersion > submittedFrom
              }
              onSubmitted={() => {
                setSubmittedFrom(assessment.rowVersion);
              }}
              templates={templates}
              assessmentId={assessment.id}
              rowVersion={assessment.rowVersion}
              disabled={locked}
              existing={existingDetails}
              onDirtyChange={reportDetails}
            />
          </section>
        </div>

        <div hidden={tab !== "scoring"} className="min-w-0">
          <ScoringPanel
            assessmentId={assessment.id}
            mode={assessment.scoringMode}
            shuffled={assessment.shuffled}
            items={scored}
            locked={locked}
            busy={pending}
            run={run}
            onUnsavedChange={reportScoring}
          />
        </div>

        <div hidden={tab !== "approval"} className="min-w-0">
          <div className="flex min-w-0 flex-col gap-6">
            <ApprovalPanel
              assessmentId={assessment.id}
              state={approval}
              busy={pending}
              run={run}
              hrefFor={tabHref}
              onJump={jump}
              unsaved={unsaved}
            />
            {children}
          </div>
        </div>
      </div>

      <Modal
        open={!locked && picker !== null}
        onOpenChange={(open) => {
          if (!open) closePicker();
        }}
        title={t("picker.heading", { section: pickedSection?.title ?? "" })}
        className="sm:max-w-3xl"
      >
        {picker && (
          <div className="flex min-w-0 flex-col gap-3">
            {feedback(PICKER_RESULT_ID)}
            <ItemPicker
              assessmentId={assessment.id}
              basePath={basePath}
              sections={outline}
              pickSectionId={picker.sectionId}
              query={picker.query}
              list={picker.list}
              added={picker.added}
              pending={picker.pending}
              since={since}
              focusAfterAdd={PICKER_RESULT_ID}
              locked={locked}
              busy={pending}
              run={run}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
