import { and, eq } from "drizzle-orm";
import { authorizeAction } from "@/features/auth";
import { handlePictureRequest } from "@/features/review";
import { runAsUser } from "@/lib/db/client";
import { getDb } from "@/lib/db/runtime";
import { questionVersions } from "@/lib/db/schema";
import { getObjectStore } from "@/lib/storage";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ versionId: string }> },
): Promise<Response> {
  const { versionId } = await params;
  return handlePictureRequest(versionId, {
    authorize: authorizeAction,
    // Under RLS as the signed-in teacher: another teacher's version is simply not found.
    readRow: (userId, id) =>
      runAsUser(getDb(), userId, async (tx) => {
        const rows = await tx
          .select({
            questionId: questionVersions.questionId,
            illustration: questionVersions.illustration,
          })
          .from(questionVersions)
          .where(and(eq(questionVersions.id, id), eq(questionVersions.ownerId, userId)))
          .limit(1);
        return rows.at(0) ?? null;
      }),
    getStore: getObjectStore,
  });
}
