// What a teacher's edit of a question and of a stimulus share: when it must wait, what follows
// the new version, and what happens to an approval.
import { and, eq } from "drizzle-orm";
import { generationRequests, jobs, questionSources, questions } from "@/lib/db/schema";
import type { AnyDb } from "@/features/generation";
import type { QuestionStatus } from "@/features/verification";

// Same terminal set as src/lib/jobs/client/status.ts (isTerminal).
const TERMINAL_JOB_STATUSES = ["succeeded", "failed", "cancelled"];

/** The pipeline of this request may still verify or regenerate its questions. */
export async function requestStillRunning(
  db: AnyDb,
  input: { ownerId: string; requestId: string | null },
): Promise<boolean> {
  if (input.requestId === null) return false;
  const job = (
    await db
      .select({ status: jobs.status })
      .from(generationRequests)
      .innerJoin(
        jobs,
        and(eq(jobs.id, generationRequests.jobId), eq(jobs.ownerId, input.ownerId)),
      )
      .where(
        and(
          eq(generationRequests.id, input.requestId),
          eq(generationRequests.ownerId, input.ownerId),
        ),
      )
      .limit(1)
  ).at(0);
  return job !== undefined && !TERMINAL_JOB_STATUSES.includes(job.status);
}

/** The curriculum anchor belongs to each version (the trace reads it from the version). */
export async function copyVersionSources(
  db: AnyDb,
  input: { ownerId: string; fromVersionId: string; toVersionId: string; now: Date },
): Promise<void> {
  const sources = await db
    .select()
    .from(questionSources)
    .where(
      and(
        eq(questionSources.questionVersionId, input.fromVersionId),
        eq(questionSources.ownerId, input.ownerId),
      ),
    );
  if (sources.length === 0) return;
  await db.insert(questionSources).values(
    sources.map((source) => ({
      ownerId: input.ownerId,
      questionVersionId: input.toVersionId,
      kind: source.kind,
      topicId: source.topicId,
      materialId: source.materialId,
      materialPageId: source.materialPageId,
      sectionId: source.sectionId,
      anchorLabel: source.anchorLabel,
      excerpt: source.excerpt,
      createdAt: input.now,
    })),
  );
}

/**
 * An approval never carries over to different content, except in the bank: a banked question
 * stays banked on the new version unless its checks find a mismatch (VER-07).
 */
export function approvalAfterEdit(
  question: { status: string; bankedAt: Date | null },
  version: { id: string; status: QuestionStatus },
  now: Date,
): Partial<typeof questions.$inferInsert> {
  if (question.status !== "approved") return {};
  return question.bankedAt !== null && version.status !== "ketidaksesuaian"
    ? { approvedVersionId: version.id, approvedAt: now, approvalOverride: null }
    : {
        status: "draft",
        approvedVersionId: null,
        approvedAt: null,
        approvalOverride: null,
        bankedAt: null,
      };
}
