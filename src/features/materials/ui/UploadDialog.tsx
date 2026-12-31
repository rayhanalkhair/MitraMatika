"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/modal";
import type { FolderItem } from "../service/library";
import { primaryButton, secondaryButton } from "./styles";
import { UploadDropzone, type UploadActivity } from "./UploadDropzone";

const IDLE: UploadActivity = { running: 0, failed: 0, percent: 0 };

const UploadContext = createContext<{
  activity: UploadActivity;
  open: boolean;
  show: () => void;
} | null>(null);

/**
 * The upload pop-up, around the page that opens it with `UploadButton`. It stays mounted while
 * closed and wherever the button moves, so uploads carry on.
 */
export function UploadDialog({
  usedBytes,
  folders,
  folderId,
  children,
}: {
  usedBytes: number;
  folders: FolderItem[];
  folderId?: string;
  children: ReactNode;
}) {
  const t = useTranslations("materials.upload");
  const [open, setOpen] = useState(false);
  const [activity, setActivity] = useState(IDLE);
  const show = () => {
    setOpen(true);
  };

  return (
    <UploadContext value={{ activity, open, show }}>
      {children}
      <Modal open={open} onOpenChange={setOpen} title={t("title")} keepMounted>
        <UploadDropzone
          usedBytes={usedBytes}
          folders={folders}
          folderId={folderId}
          onActivity={setActivity}
        />
      </Modal>
    </UploadContext>
  );
}

/** "Unggah materi", with how far the uploads behind the closed pop-up are beside it. */
export function UploadButton() {
  const t = useTranslations("materials.upload");
  const upload = useContext(UploadContext);
  if (!upload) throw new Error("UploadButton needs UploadDialog around it");
  const { open, show } = upload;
  const { running, failed, percent } = upload.activity;

  return (
    <>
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
    </>
  );
}
