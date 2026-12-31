"use client";

import { Menu } from "@base-ui/react/menu";
import {
  ChevronRight,
  Ellipsis,
  Folder,
  FolderInput,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Collapse } from "@/components/ui/collapse";
import { destructiveTextClass } from "@/components/ui/destructive";
import { HintTip } from "@/components/ui/hint-tip";
import { Modal } from "@/components/ui/modal";
import { TrashFolderDialog } from "@/features/trash/ui/TrashFolderDialog";
import { cn } from "@/lib/utils";
import type { MaterialQuery } from "../schema/library";
import type { FolderItem } from "../service/library";
import { FolderForm, type FolderTask } from "./FolderForm";
import { LiveNotice, type Notice } from "./LiveNotice";
import { materialsHref } from "./materials-href";
import { iconButton, secondaryButton } from "./styles";

const linkClass = (current: boolean) =>
  cn(
    "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg px-2 text-sm font-medium transition-colors duration-150 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    current ? "bg-accent text-primary" : "text-foreground",
  );

const squareClass =
  "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-popup-open:bg-accent";

const itemClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium select-none data-highlighted:bg-secondary";

type Task = FolderTask | { type: "trash"; folder: FolderItem };

/**
 * The folders (one level of subfolders): links that filter the list. Parents start closed, except
 * the one around the folder being viewed. Each folder has a menu to rename, move and trash it; the
 * head's button adds one. On a phone the list opens in a sheet.
 */
export function FolderTree({
  folders,
  query,
}: {
  folders: FolderItem[];
  query: MaterialQuery;
}) {
  const t = useTranslations("materials.folders");
  const current = folders.find((folder) => folder.id === query.folder) ?? null;
  const around = current?.parentId ?? null;
  const [opened, setOpened] = useState<ReadonlySet<string>>(
    () => new Set(around ? [around] : []),
  );
  const [seen, setSeen] = useState(around);
  const [sheet, setSheet] = useState(false);
  const [task, setTask] = useState<Task | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const opener = useRef<HTMLElement | null>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLButtonElement>(null);

  // Arriving in another subfolder opens its parent; what the teacher opened stays open.
  if (seen !== around) {
    setSeen(around);
    if (around) setOpened(new Set([...opened, around]));
  }

  // The pop-ups have no button of their own, so focus is put back by hand.
  useEffect(() => {
    if (task !== null) return;
    const target = opener.current;
    opener.current = null;
    if (!target) return;
    const frame = requestAnimationFrame(() => {
      (target.isConnected ? target : addRef.current)?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [task]);

  function start(next: Task) {
    // From the sheet, the sheet closes first: its button is where focus can come back to.
    if (sheet) opener.current = sheetRef.current;
    setSheet(false);
    setNotice(null);
    setTask(next);
  }

  function toggle(id: string) {
    const next = new Set(opened);
    if (!next.delete(id)) next.add(id);
    setOpened(next);
  }

  function row(folder: FolderItem, children: FolderItem[]) {
    const open = opened.has(folder.id);
    const active = query.folder === folder.id;
    return (
      <li key={folder.id} className="min-w-0">
        <div className="flex min-w-0 items-center">
          {children.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={t(open ? "close" : "open", { name: folder.name })}
              onClick={() => {
                toggle(folder.id);
              }}
              className={squareClass}
            >
              <ChevronRight
                aria-hidden="true"
                className={cn("motion-arrow size-4", open && "rotate-90")}
              />
            </button>
          ) : (
            folder.parentId === null && (
              <span aria-hidden="true" className="w-11 shrink-0" />
            )
          )}
          <Link
            href={materialsHref(query, { folder: folder.id })}
            aria-current={active ? "page" : undefined}
            onClick={() => {
              setSheet(false);
            }}
            className={linkClass(active)}
          >
            <Folder aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 break-words">{folder.name}</span>{" "}
            <span aria-hidden="true" className="text-xs text-muted-foreground">
              {folder.materialCount}
            </span>
            <span className="sr-only">{t("count", { count: folder.materialCount })}</span>
          </Link>
          <FolderMenu
            folder={folder}
            onOpen={(trigger) => {
              opener.current = trigger;
            }}
            onPick={start}
          />
        </div>
        {children.length > 0 && (
          <Collapse open={open} unmount>
            <ul className="ms-5 flex min-w-0 flex-col gap-1 border-s ps-7 pt-1">
              {children.map((child) => row(child, []))}
            </ul>
          </Collapse>
        )}
      </li>
    );
  }

  const list = (
    <nav aria-label={t("navLabel")} className="min-w-0">
      <ul className="flex min-w-0 flex-col gap-1">
        <li className="flex">
          <Link
            href={materialsHref(query, { folder: undefined })}
            aria-current={query.folder === undefined ? "page" : undefined}
            onClick={() => {
              setSheet(false);
            }}
            className={linkClass(query.folder === undefined)}
          >
            <FolderOpen aria-hidden="true" className="size-4 shrink-0" />
            {t("all")}
          </Link>
        </li>
        {folders
          .filter((folder) => folder.parentId === null)
          .map((parent) =>
            row(
              parent,
              folders.filter((folder) => folder.parentId === parent.id),
            ),
          )}
      </ul>
      {folders.length === 0 && (
        <p className="px-2 py-2 text-sm text-muted-foreground">{t("empty")}</p>
      )}
    </nav>
  );

  return (
    <section aria-labelledby="folders-heading" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-center gap-1">
        <h2 id="folders-heading" className="font-heading text-lg font-semibold">
          {t("heading")}
        </h2>
        <HintTip label={t("heading")}>{t("hint")}</HintTip>
        <button
          ref={addRef}
          type="button"
          aria-label={t("create.heading")}
          title={t("create.heading")}
          onClick={(event) => {
            opener.current = event.currentTarget;
            start({ type: "create" });
          }}
          className={`${iconButton} ml-auto`}
        >
          <Plus aria-hidden="true" className="size-4" />
        </button>
      </div>
      <button
        ref={sheetRef}
        type="button"
        aria-label={t("choose", { name: current?.name ?? t("all") })}
        onClick={() => {
          setSheet(true);
        }}
        className={`${secondaryButton} justify-between xl:hidden`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Folder aria-hidden="true" className="size-4 shrink-0" />
          <span className="truncate">{current?.name ?? t("all")}</span>
        </span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
      </button>
      <LiveNotice notice={notice} />
      <div className="max-xl:hidden">{list}</div>

      {sheet && (
        <Modal open onOpenChange={setSheet} title={t("heading")}>
          {list}
        </Modal>
      )}
      {task?.type === "trash" && (
        <TrashFolderDialog
          folderId={task.folder.id}
          viewed={task.folder.id === query.folder}
          onClose={() => {
            setTask(null);
          }}
        />
      )}
      {task && task.type !== "trash" && (
        <FolderForm
          task={task}
          folders={folders}
          current={current}
          onClose={() => {
            setTask(null);
          }}
          onDone={(text) => {
            setTask(null);
            setNotice({ kind: "status", text });
          }}
        />
      )}
    </section>
  );
}

function FolderMenu({
  folder,
  onOpen,
  onPick,
}: {
  folder: FolderItem;
  onOpen: (trigger: HTMLElement) => void;
  onPick: (task: Task) => void;
}) {
  const t = useTranslations("materials.folders");
  const pick = (type: "rename" | "move" | "trash") => () => {
    onPick({ type, folder });
  };
  return (
    <Menu.Root>
      <Menu.Trigger
        onClick={(event) => {
          onOpen(event.currentTarget);
        }}
        aria-label={t("menu", { name: folder.name })}
        className={squareClass}
      >
        <Ellipsis aria-hidden="true" className="size-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50">
          <Menu.Popup className="motion-pop flex min-w-44 flex-col rounded-lg border bg-card p-1 shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <Menu.Item onClick={pick("rename")} className={itemClass}>
              <Pencil aria-hidden="true" className="size-4 shrink-0" />
              {t("actions.rename")}
            </Menu.Item>
            <Menu.Item onClick={pick("move")} className={itemClass}>
              <FolderInput aria-hidden="true" className="size-4 shrink-0" />
              {t("actions.move")}
            </Menu.Item>
            <Menu.Item
              onClick={pick("trash")}
              className={cn(itemClass, destructiveTextClass)}
            >
              <Trash2 aria-hidden="true" className="size-4 shrink-0" />
              {t("actions.trash")}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
