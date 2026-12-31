// Rendered only by FolderTree, whose "use client" boundary it shares; not an entry file, so its
// callback props never cross from the server.
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId, useState, type SubmitEvent } from "react";
import { SearchableSelect } from "@/components/ui/combobox";
import { Modal } from "@/components/ui/modal";
import {
  createFolderAction,
  moveFolderAction,
  renameFolderAction,
  type FolderActionState,
} from "../actions/folders";
import { MAX_FOLDER_NAME } from "../schema/library";
import type { FolderItem } from "../service/library";
import { fieldOf } from "./form-field";
import { control, noticeClass, primaryButton, secondaryButton } from "./styles";

export type FolderTask =
  { type: "create" } | { type: "rename" | "move"; folder: FolderItem };

const TOP = "";

/** The pop-up that creates, renames or moves a folder. A refusal stays in it, as an alert. */
export function FolderForm({
  task,
  folders,
  current,
  onClose,
  onDone,
}: {
  task: FolderTask;
  folders: FolderItem[];
  current: FolderItem | null;
  onClose: () => void;
  /** The change was made; the text says what. */
  onDone: (text: string) => void;
}) {
  const t = useTranslations("materials.folders");
  const router = useRouter();
  const id = useId();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const moving = task.type === "create" ? null : task.folder;
  const places = [
    { value: TOP, label: t("create.topLevel") },
    ...folders
      .filter((folder) => folder.parentId === null && folder.id !== moving?.id)
      .map((folder) => ({
        value: folder.id,
        label: t("create.inside", { name: folder.name }),
      })),
  ];
  const copy = {
    create: {
      title: t("create.heading"),
      submit: t("create.submit"),
      done: t("create.created"),
    },
    rename: {
      title: t("rename.title"),
      submit: t("rename.submit"),
      done: t("rename.done"),
    },
    move: {
      title: t("move.title", { name: moving?.name ?? "" }),
      submit: t("move.submit"),
      done: t("move.done"),
    },
  }[task.type];

  function change(form: HTMLFormElement): Promise<FolderActionState> {
    const name = fieldOf(form, "name");
    const parentId = fieldOf(form, "parentId", TOP) || null;
    if (task.type === "create") return createFolderAction({ name, parentId });
    const folderId = task.folder.id;
    return task.type === "rename"
      ? renameFolderAction({ folderId, name })
      : moveFolderAction({ folderId, parentId });
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setError(null);
    let result: FolderActionState;
    try {
      result = await change(form);
    } catch {
      // The request itself failed (network, a new deploy): nothing was confirmed.
      result = { ok: false, error: "generic" };
    } finally {
      setBusy(false);
    }
    if (!result.ok) {
      setError(t(`errors.${result.error}`));
      return;
    }
    router.refresh();
    onDone(copy.done);
  }

  return (
    <Modal
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={copy.title}
      footer={
        <>
          <button type="button" onClick={onClose} className={secondaryButton}>
            {t("cancel")}
          </button>
          <button
            type="submit"
            form={`${id}-form`}
            disabled={busy}
            className={primaryButton}
          >
            {copy.submit}
          </button>
        </>
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={(event) => void submit(event)}
        className="flex min-w-0 flex-col gap-3"
      >
        {task.type !== "move" && (
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            {task.type === "create" ? t("create.name") : t("rename.name")}
            <input
              name="name"
              required
              maxLength={MAX_FOLDER_NAME}
              defaultValue={moving?.name}
              className={control}
            />
          </label>
        )}
        {task.type !== "rename" && (
          <div className="flex min-w-0 flex-col gap-1">
            <label htmlFor={`${id}-parent`} className="text-sm font-medium">
              {task.type === "create" ? t("create.parent") : t("move.parent")}
            </label>
            <SearchableSelect
              id={`${id}-parent`}
              name="parentId"
              defaultValue={
                moving
                  ? (moving.parentId ?? TOP)
                  : (current?.parentId ?? current?.id ?? TOP)
              }
              options={places}
              className={control}
            />
          </div>
        )}
        {error && (
          <p role="alert" className={noticeClass("alert")}>
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
