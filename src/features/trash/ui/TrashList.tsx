"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen,
  Calculator,
  ClipboardList,
  FileQuestion,
  Folder,
  LayoutTemplate,
  Lock,
  RotateCcw,
  SearchX,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { MathText } from "@/components/math/MathText";
import { DataTable, type DataColumn } from "@/components/ui/data-table";
import { destructiveTextClass } from "@/components/ui/destructive";
import type { TrashActionResult } from "../actions/action-support";
import { deleteAssessmentAction, restoreAssessmentAction } from "../actions/assessment";
import { deletePermanentlyAction } from "../actions/delete-permanently";
import {
  deleteFolderAction,
  deleteMaterialAction,
  restoreFolderAction,
  restoreMaterialAction,
} from "../actions/material";
import { restoreQuestionAction } from "../actions/restore";
import { deleteSolverSessionAction, restoreSolverSessionAction } from "../actions/solver";
import { deleteTemplateAction, restoreTemplateAction } from "../actions/template";
import type { TrashKind } from "../schema/trash-query";
import type { TrashEntry } from "../service/trash-page";
import { ConfirmDialog, secondaryButtonClass } from "./ConfirmDialog";
import { useTrashErrorText } from "./error-key";
import { TRASH_PATH } from "./trash-href";

type Notice = { kind: "status" | "alert"; text: string } | null;

/** A button label from a problem excerpt: no maths delimiters, at most 60 characters. */
function plainLabel(text: string): string {
  const plain = text.replace(/\$/g, "").replace(/\s+/g, " ").trim();
  return plain.length > 60 ? `${plain.slice(0, 59)}…` : plain;
}

const KIND_ICONS: Record<TrashKind, LucideIcon> = {
  question: FileQuestion,
  assessment: ClipboardList,
  template: LayoutTemplate,
  material: BookOpen,
  folder: Folder,
  solver_session: Calculator,
};

/** The second, quiet line under a row's name, cut to one line with the whole text on hover. */
function Note({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <span title={text} className="block truncate text-muted-foreground">
      {children}
      {text}
    </span>
  );
}

/** One row of the trash, whatever it holds: what it shows and what its buttons do. */
interface Row {
  key: string;
  kind: TrashKind;
  name: ReactNode;
  deletedAt: string;
  daysLeft: number;
  /** Shown instead of the days left: the row is kept until something else goes first. */
  keptBecause?: string;
  restoreLabel: string;
  deleteLabel: string;
  restore: () => Promise<TrashActionResult>;
  deleteForever: () => Promise<TrashActionResult>;
  /** The announcement after a restore (it may depend on what the restore reports). */
  restored: (result: Extract<TrashActionResult, { ok: true }>) => string;
  deleted: string;
  confirmTitle: string;
  /** What a permanent delete takes, one line each. */
  confirmItems: string[];
  confirmNote?: string;
}

const NAME_CLASS = "block truncate font-semibold";

/**
 * Everything in the trash as one table: each row with the days it has left, a restore button and a
 * delete-for-good button behind a confirmation that lists what goes. Outcomes are announced in one
 * polite status region (errors in an alert), which takes focus when the row it came from is gone.
 */
export function TrashList({
  entries,
  filtered,
}: {
  entries: TrashEntry[];
  /** Whether filters are on: an empty list then means they match nothing. */
  filtered: boolean;
}) {
  const t = useTranslations("trash");
  const router = useRouter();
  const errorText = useTrashErrorText();
  const locale = useLocale();
  const format = useFormatter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [confirming, setConfirming] = useState<Row | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const openerRef = useRef<HTMLButtonElement | null>(null);
  // Set when an outcome should take focus. The move happens in an effect, after React has
  // committed: by then the modal dialog has left the document, so the region is no longer inert.
  const [focusNotice, setFocusNotice] = useState(0);

  useEffect(() => {
    if (focusNotice > 0 && confirming === null) noticeRef.current?.focus();
  }, [focusNotice, confirming]);

  const titles = (list: string[]) =>
    new Intl.ListFormat(locale, { style: "long", type: "conjunction" }).format(
      list.map((title) => `“${title}”`),
    );

  function toRow(entry: TrashEntry): Row {
    const shared = {
      deletedAt: entry.item.deletedAt,
      daysLeft: entry.item.daysLeft,
      kind: entry.kind,
    };
    switch (entry.kind) {
      case "question": {
        const { item } = entry;
        const kept =
          item.pinnedBy.length > 0
            ? t("keptWhilePinned", { assessments: titles(item.pinnedBy) })
            : undefined;
        return {
          ...shared,
          key: `question:${item.questionId}`,
          name: (
            <>
              <MathText
                text={item.stemExcerptMd.replaceAll("$$", "$")}
                className={`${NAME_CLASS} whitespace-nowrap!`}
              />
              <Note text={kept ?? item.topicTitle} />
            </>
          ),
          keptBecause: kept,
          restoreLabel: t("restoreLabel", { topic: item.topicTitle }),
          deleteLabel: t("deleteForeverLabel", { topic: item.topicTitle }),
          restore: () => restoreQuestionAction({ questionId: item.questionId }),
          deleteForever: () => deletePermanentlyAction({ questionId: item.questionId }),
          restored: () => t("restored"),
          deleted: t("deleted"),
          confirmTitle: t("confirm.title"),
          confirmItems: [
            t("confirm.itemQuestion"),
            t("confirm.itemVersions", { count: item.versionCount }),
            t("confirm.itemRuns"),
          ],
        };
      }
      case "assessment": {
        const { item } = entry;
        const summary = t("assessment.summary", {
          items: item.itemCount,
          sections: item.sectionCount,
        });
        return {
          ...shared,
          key: `assessment:${item.assessmentId}`,
          name: (
            <>
              <span className={NAME_CLASS}>{item.title}</span>
              <Note
                text={
                  item.approved ? `${t("assessment.approved")} · ${summary}` : summary
                }
              >
                {item.approved && (
                  <Lock aria-hidden="true" className="me-1 inline size-4" />
                )}
              </Note>
            </>
          ),
          restoreLabel: t("assessment.restoreLabel", { title: item.title }),
          deleteLabel: t("assessment.deleteForeverLabel", { title: item.title }),
          restore: () => restoreAssessmentAction({ id: item.assessmentId }),
          deleteForever: () => deleteAssessmentAction({ id: item.assessmentId }),
          restored: () => t("assessment.restored"),
          deleted: t("assessment.deleted"),
          confirmTitle: t("assessment.confirm.title"),
          confirmItems: [
            t("assessment.confirm.itemAssessment"),
            t("assessment.confirm.itemContent", {
              sections: item.sectionCount,
              items: item.itemCount,
            }),
            t("assessment.confirm.itemExports", { count: item.exportCount }),
            t("assessment.confirm.itemUsages", { count: item.usageCount }),
          ],
          confirmNote: t("assessment.confirm.keep"),
        };
      }
      case "template": {
        const { item } = entry;
        return {
          ...shared,
          key: `template:${item.templateId}`,
          name: (
            <>
              <span className={NAME_CLASS}>{item.name}</span>
              <Note text={item.schoolName} />
              {item.usedBy.length > 0 && (
                <Note text={t("template.usedBy", { assessments: titles(item.usedBy) })} />
              )}
            </>
          ),
          restoreLabel: t("template.restoreLabel", { name: item.name }),
          deleteLabel: t("template.deleteForeverLabel", { name: item.name }),
          restore: () => restoreTemplateAction({ id: item.templateId }),
          deleteForever: () => deleteTemplateAction({ id: item.templateId }),
          restored: (result) =>
            result.defaultDropped
              ? t("template.restoredNotDefault")
              : t("template.restored"),
          deleted: t("template.deleted"),
          confirmTitle: t("template.confirm.title"),
          confirmItems: [
            t("template.confirm.itemTemplate"),
            ...(item.hasLogo ? [t("template.confirm.itemLogo")] : []),
          ],
        };
      }
      case "material": {
        const { item } = entry;
        return {
          ...shared,
          key: `material:${item.materialId}`,
          name: <span className={NAME_CLASS}>{item.title}</span>,
          restoreLabel: t("material.restoreLabel", { title: item.title }),
          deleteLabel: t("material.deleteForeverLabel", { title: item.title }),
          restore: () => restoreMaterialAction({ id: item.materialId }),
          deleteForever: () => deleteMaterialAction({ id: item.materialId }),
          restored: () => t("material.restored"),
          deleted: t("material.deleted"),
          confirmTitle: t("material.confirm.title"),
          confirmItems: [
            t("material.confirm.itemFile"),
            ...(item.kind === "pdf" || item.kind === "image"
              ? [t("material.confirm.itemPageImages")]
              : []),
            t("material.confirm.itemText"),
            ...(item.sectionCount > 0
              ? [t("material.confirm.itemSections", { count: item.sectionCount })]
              : []),
          ],
          confirmNote: t("material.confirm.keep"),
        };
      }
      case "folder": {
        const { item } = entry;
        return {
          ...shared,
          key: `folder:${item.folderId}`,
          name: <span className={NAME_CLASS}>{item.name}</span>,
          restoreLabel: t("folder.restoreLabel", { name: item.name }),
          deleteLabel: t("folder.deleteForeverLabel", { name: item.name }),
          restore: () => restoreFolderAction({ id: item.folderId }),
          deleteForever: () => deleteFolderAction({ id: item.folderId }),
          restored: () => t("folder.restored"),
          deleted: t("folder.deleted"),
          confirmTitle: t("folder.confirm.title"),
          confirmItems: [t("folder.confirm.itemFolder")],
          confirmNote: t("folder.confirm.keep"),
        };
      }
      case "solver_session": {
        const { item } = entry;
        return {
          ...shared,
          key: `solver_session:${item.sessionId}`,
          name: (
            <MathText
              text={(item.excerptMd || t("solverSession.untitled")).replaceAll("$$", "$")}
              className={`${NAME_CLASS} whitespace-nowrap!`}
            />
          ),
          restoreLabel: t("solverSession.restoreLabel", {
            problem: plainLabel(item.excerptMd),
          }),
          deleteLabel: t("solverSession.deleteForeverLabel", {
            problem: plainLabel(item.excerptMd),
          }),
          restore: () => restoreSolverSessionAction({ id: item.sessionId }),
          deleteForever: () => deleteSolverSessionAction({ id: item.sessionId }),
          restored: () => t("solverSession.restored"),
          deleted: t("solverSession.deleted"),
          confirmTitle: t("solverSession.confirm.title"),
          confirmItems: [
            t("solverSession.confirm.itemSession"),
            ...(item.solutionCount > 0
              ? [
                  t("solverSession.confirm.itemSolutions", {
                    count: item.solutionCount,
                  }),
                ]
              : []),
            ...(item.hasPhoto ? [t("solverSession.confirm.itemPhoto")] : []),
          ],
        };
      }
    }
  }

  const rows = entries.map(toRow);

  const columns: DataColumn<Row>[] = [
    {
      key: "kind",
      header: t("table.kind"),
      cell: (row) => {
        const Icon = KIND_ICONS[row.kind];
        return (
          <span className="inline-flex items-center gap-2">
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            {t(`kinds.${row.kind}`)}
          </span>
        );
      },
    },
    { key: "name", header: t("table.name"), primary: true, cell: (row) => row.name },
    {
      key: "deleted",
      header: t("table.deleted"),
      cell: (row) => (
        <>
          <span className="@xl:hidden">{t("table.deletedPrefix")} </span>
          {format.dateTime(new Date(row.deletedAt), { dateStyle: "medium" })}
        </>
      ),
    },
    {
      key: "left",
      header: t("table.left"),
      cell: (row) =>
        row.keptBecause ? t("kept") : t("daysLeft", { days: row.daysLeft }),
    },
  ];

  function settled(text: string) {
    setNotice({ kind: "status", text });
    // The row is about to go: keep focus on something that stays.
    setFocusNotice((n) => n + 1);
    router.refresh();
  }

  async function restore(row: Row) {
    setBusyKey(row.key);
    setNotice(null);
    const result = await row.restore();
    setBusyKey(null);
    if (!result.ok) {
      setNotice({ kind: "alert", text: errorText(result, row.kind) });
      return;
    }
    settled(row.restored(result));
  }

  async function deleteForever(row: Row) {
    setBusyKey(row.key);
    setConfirmError(null);
    const result = await row.deleteForever();
    setBusyKey(null);
    if (!result.ok) {
      setConfirmError(errorText(result, row.kind));
      return;
    }
    setConfirming(null);
    settled(row.deleted);
  }

  const EmptyIcon = filtered ? SearchX : Trash2;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <p
        ref={noticeRef}
        tabIndex={-1}
        role={notice?.kind === "alert" ? "alert" : "status"}
        className={
          notice
            ? `rounded-lg border px-4 py-3 text-sm focus-visible:outline-none ${notice.kind === "alert" ? "border-destructive/40 text-destructive" : "border-border bg-card"}`
            : "sr-only"
        }
      >
        {notice?.text}
      </p>
      {rows.length === 0 ? (
        <div className="flex min-w-0 flex-col items-center gap-3 rounded-lg border bg-card px-6 py-12 text-center shadow-card">
          <span
            aria-hidden="true"
            className="flex size-14 items-center justify-center rounded-lg bg-accent text-primary"
          >
            <EmptyIcon className="size-7" />
          </span>
          <p className="font-heading text-lg font-bold">
            {filtered ? t("noMatch") : t("empty")}
          </p>
          <p className="max-w-sm text-sm text-muted-foreground">
            {filtered ? t("noMatchHint") : t("emptyHint")}
          </p>
          {filtered && (
            <Link href={TRASH_PATH} className={secondaryButtonClass}>
              {t("noMatchAction")}
            </Link>
          )}
        </div>
      ) : (
        <DataTable
          label={t("table.label")}
          columns={columns}
          rows={rows}
          rowKey={(row) => row.key}
          actions={{
            header: t("table.actions"),
            cell: (row) => {
              const busy = busyKey === row.key;
              return (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    aria-busy={busy}
                    aria-label={row.restoreLabel}
                    onClick={() => void restore(row)}
                    className={`${secondaryButtonClass} whitespace-nowrap`}
                  >
                    <RotateCcw aria-hidden="true" className="size-4" />
                    {busy && !confirming ? t("restoring") : t("restore")}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={row.deleteLabel}
                    onClick={(event) => {
                      openerRef.current = event.currentTarget;
                      setConfirmError(null);
                      setConfirming(row);
                    }}
                    className={`${secondaryButtonClass} ${destructiveTextClass} whitespace-nowrap`}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    {t("deleteForever")}
                  </button>
                </>
              );
            },
          }}
        />
      )}
      {confirming && (
        <ConfirmDialog
          title={confirming.confirmTitle}
          confirmLabel={t("confirm.confirm")}
          workingLabel={t("confirm.working")}
          cancelLabel={t("confirm.cancel")}
          busy={busyKey === confirming.key}
          error={confirmError}
          onConfirm={() => void deleteForever(confirming)}
          onClosed={() => {
            setConfirming(null);
            openerRef.current?.focus();
          }}
        >
          <p>{t("confirm.description")}</p>
          <ul className="list-disc ps-5 text-foreground">
            {confirming.confirmItems.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          {confirming.confirmNote && <p>{confirming.confirmNote}</p>}
        </ConfirmDialog>
      )}
    </div>
  );
}
