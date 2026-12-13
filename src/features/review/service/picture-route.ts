// The app's own address for a question's picture. The row is read as the signed-in teacher, the key
// must sit in their own folder, and the type sent is the one read from the bytes.
import "server-only";
import type { ActionAuthorization } from "@/features/auth";
import { inspectPicture } from "@/lib/ai/illustration";
import { isOwnPictureKey, readPicture } from "@/lib/illustration";
import { isUuid } from "@/lib/jobs/status";
import { logger } from "@/lib/logger";
import type { ObjectStore } from "@/lib/storage/types";

export interface PictureRouteDeps {
  authorize: () => Promise<ActionAuthorization>;
  readRow: (
    userId: string,
    versionId: string,
  ) => Promise<{ questionId: string; illustration: unknown } | null>;
  getStore: () => Pick<ObjectStore, "get">;
}

const answer = (status: number) =>
  new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function handlePictureRequest(
  versionId: string,
  deps: PictureRouteDeps,
): Promise<Response> {
  const authorization = await deps.authorize();
  if (!authorization.ok) return answer(401);
  if (!isUuid(versionId)) return answer(404);
  const userId = authorization.data.userId;
  try {
    const row = await deps.readRow(userId, versionId);
    const picture = row && readPicture(row.illustration);
    if (!picture || !isOwnPictureKey(picture.key, userId, row.questionId)) {
      return answer(404);
    }
    const bytes = await deps.getStore().get(picture.key);
    const found = bytes && inspectPicture(bytes);
    if (!found) return answer(404);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": found.contentType,
        "Content-Length": String(bytes.byteLength),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        // A version never changes its picture.
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    logger.error(
      {
        module: "review",
        errorName: error instanceof Error ? error.name : "unknown",
      },
      "review: could not serve a picture",
    );
    return answer(500);
  }
}
