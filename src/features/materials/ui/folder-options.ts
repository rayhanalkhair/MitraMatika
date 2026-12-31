import type { FolderItem } from "../service/library";

/** Every folder as an option, each subfolder under its parent and named with it. */
export function folderOptions(folders: FolderItem[]) {
  return folders
    .filter((folder) => folder.parentId === null)
    .flatMap((parent) => [
      { value: parent.id, label: parent.name },
      ...folders
        .filter((folder) => folder.parentId === parent.id)
        .map((child) => ({ value: child.id, label: `${parent.name} / ${child.name}` })),
    ]);
}
