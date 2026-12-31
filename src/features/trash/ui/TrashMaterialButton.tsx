"use client";

import { useTranslations } from "next-intl";
import { trashMaterialAction } from "../actions/material";
import { MoveToTrashButton } from "./MoveToTrashButton";

/**
 * Moves a learning material to the trash after a confirmation. The detail page's button goes back to
 * the list; the list's icon button (`compact`) stays on the list as it is filtered.
 */
export function TrashMaterialButton({
  materialId,
  title,
  compact = false,
}: {
  materialId: string;
  title: string;
  compact?: boolean;
}) {
  const t = useTranslations("trash.moveMaterial");
  return (
    <MoveToTrashButton
      entity="material"
      onTrash={() => trashMaterialAction({ id: materialId })}
      afterTrash={compact ? undefined : "/materials"}
      compact={compact}
      copy={{
        button: t("button"),
        buttonLabel: t("buttonLabel", { title }),
        title: t("title"),
        description: t("description"),
        cancel: t("cancel"),
        confirm: t("confirm"),
        working: t("working"),
      }}
    />
  );
}
