// The bytes of the pictures an export or the preview prints (D-053).
import "server-only";
import { inspectPicture } from "@/lib/ai/illustration";
import { isOwnPictureKey } from "@/lib/illustration";
import { logger } from "@/lib/logger";
import type { ObjectStore } from "@/lib/storage/types";
import type { ExportSnapshot } from "./document-model";

/**
 * The picture of each pinned version that has one, by version id. One that cannot be read, or is
 * not a picture in this owner's own folder, is left out: the document model marks its question.
 */
export async function loadPictures(
  store: Pick<ObjectStore, "get">,
  ownerId: string,
  snapshot: ExportSnapshot,
): Promise<Map<string, Uint8Array>> {
  const pictures = new Map<string, Uint8Array>();
  for (const item of snapshot.sections.flatMap((section) => section.items)) {
    const picture = snapshot.versions.get(item.versionId)?.picture;
    if (!picture || pictures.has(item.versionId)) continue;
    if (!isOwnPictureKey(picture.key, ownerId, item.questionId)) continue;
    try {
      const bytes = await store.get(picture.key);
      if (bytes && inspectPicture(bytes)) pictures.set(item.versionId, bytes);
    } catch (error) {
      logger.warn(
        {
          module: "export",
          errorName: error instanceof Error ? error.name : "unknown",
        },
        "export: a question's picture could not be read",
      );
    }
  }
  return pictures;
}
