"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { trashFolderAction } from "../actions/material";
import { ConfirmDialog } from "./ConfirmDialog";
import { useTrashErrorText } from "./error-key";

/**
 * Asks before moving an empty material folder to the trash (the materials page). Mounted only while
 * asked; `viewed` says the page shows that folder, so it goes back to all materials.
 */
export function TrashFolderDialog({
  folderId,
  viewed,
  onClose,
}: {
  folderId: string;
  viewed: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("trash.moveFolder");
  const router = useRouter();
  const errorText = useTrashErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const result = await trashFolderAction({ id: folderId });
    setBusy(false);
    if (!result.ok) {
      setError(errorText(result, "folder"));
      return;
    }
    if (viewed) router.push("/materials");
    else router.refresh();
    onClose();
  }

  return (
    <ConfirmDialog
      title={t("title")}
      confirmLabel={t("confirm")}
      workingLabel={t("working")}
      cancelLabel={t("cancel")}
      busy={busy}
      error={error}
      onConfirm={() => void confirm()}
      onClosed={onClose}
    >
      <p>{t("description")}</p>
    </ConfirmDialog>
  );
}
