"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Modal } from "@/components/ui/modal";
import type { FolderItem } from "../service/library";
import { primaryButton, secondaryButton } from "./styles";
import { UploadDropzone, type UploadActivity } from "./UploadDropzone";

const IDLE: UploadActivity = { running: 0, failed: 0, percent: 0 };

/**
 * "Unggah materi" and its pop-up. The pop-up stays mounted while closed, so uploads carry on and
 * the page shows how far they are.
 */
export function UploadDialog({
  usedBytes,
  folders,
  folderId,
}: {
  usedBytes: number;
  folders: FolderItem[];
  folderId?: string;
}) {
  const t = useTranslations("materials.upload");
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(IDLE);
  const { running, failed, percent } = activity;
  const show = () => {
    setOpen(true);
  };

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {!open && running > 0 && (
        <button
          type="button"
          onClick={show}
          className={`${secondaryButton} relative overflow-hidden`}
        >
          {t("running", { count: running, percent })}
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 h-1 bg-primary transition-[width] duration-150"
            style={{ width: `${String(percent)}%` }}
          />
        </button>
      )}
      {!open && failed > 0 && (
        <button
          type="button"
          onClick={show}
          className={`${secondaryButton} border-destructive/30 text-destructive`}
        >
          {t("failedCount", { count: failed })}
        </button>
      )}
      <button type="button" onClick={show} className={primaryButton}>
        <Upload aria-hidden="true" className="size-4" />
        {t("title")}
      </button>
      <Modal open={open} onOpenChange={setOpen} title={t("title")} keepMounted>
        <UploadDropzone
          usedBytes={usedBytes}
          folders={folders}
          folderId={folderId}
          onActivity={setActivity}
        />
      </Modal>
    </div>
  );
}
