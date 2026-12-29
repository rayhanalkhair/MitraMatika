// The `stimuli` table (D-051). Rows are immutable: an edit inserts a new one. A row goes with the
// last question version that points at it (trash/service/purge.ts).
import { and, eq, inArray, notExists, sql } from "drizzle-orm";
import { questionVersions, stimuli } from "@/lib/db/schema";
import { stimulusKind, type StimulusContent } from "@/features/question-types";
import type { AnyDb } from "./persist";

export async function insertStimulus(
  db: AnyDb,
  input: StimulusContent & { ownerId: string; now: Date },
): Promise<string> {
  const [row] = await db
    .insert(stimuli)
    .values({
      ownerId: input.ownerId,
      kind: stimulusKind(input.figure),
      bodyMd: input.bodyMd,
      figure: input.figure ?? null,
      createdAt: input.now,
    })
    .returning({ id: stimuli.id });
  return row.id;
}

/**
 * Locks these stimuli until the transaction ends, so two transactions that each remove the
 * versions of one set cannot both see the other's still there and leave the row behind.
 */
export async function lockStimuli(
  db: AnyDb,
  input: { ownerId: string; ids: string[] },
): Promise<void> {
  if (input.ids.length === 0) return;
  await db
    .select({ id: stimuli.id })
    .from(stimuli)
    .where(and(eq(stimuli.ownerId, input.ownerId), inArray(stimuli.id, input.ids)))
    .orderBy(stimuli.id)
    .for("update");
}

/** Deletes those of the given stimuli that no question version points at. */
export async function deleteUnreferencedStimuli(
  db: AnyDb,
  input: { ownerId: string; ids: string[] },
): Promise<number> {
  if (input.ids.length === 0) return 0;
  const deleted = await db
    .delete(stimuli)
    .where(
      and(
        eq(stimuli.ownerId, input.ownerId),
        inArray(stimuli.id, input.ids),
        notExists(
          db
            .select({ one: sql`1` })
            .from(questionVersions)
            .where(eq(questionVersions.stimulusId, stimuli.id)),
        ),
      ),
    )
    .returning({ id: stimuli.id });
  return deleted.length;
}
