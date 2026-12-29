// A teacher's edit of a set's stimulus (D-051). Stimulus rows are immutable, so the edit inserts a
// new one and a new version of every question of the set pointing at it: an assessment that pins an
// old version keeps the old stimulus. What the machine checked was checked against the old
// stimulus, so the claims and the second solve are dropped.
import { and, asc, count, eq, exists, gt, sql } from "drizzle-orm";
import { questions, questionVersions, stimuli } from "@/lib/db/schema";
import {
  findInvalidMathSpans,
  findPendingRegeneration,
  insertStimulus,
  insertVerificationRun,
  toDbStatus,
  type AnyDb,
} from "@/features/generation";
import {
  builtQuestionType,
  stimulusFindings,
  STIMULUS_BODY_MAX,
  withUncheckedPart,
} from "@/features/question-types";
import { readFigure, type FigureSpec } from "@/features/figures/spec";
import { decideStatus, VERIFIER_VERSION } from "@/features/verification";
import { err, ok, type Result } from "@/lib/result";
import {
  approvalAfterEdit,
  copyVersionSources,
  requestStillRunning,
} from "./version-support";

export const STIMULUS_EDITS_PER_HOUR = 30;

export interface StimulusEditFailure {
  code: "notFound" | "stale" | "notReady" | "regenerating" | "invalid" | "hourlyLimit";
}

export interface StimulusEditInput {
  ownerId: string;
  stimulusId: string;
  /** The questions of the set the teacher saw, each with its row version. */
  members: { questionId: string; rowVersion: number }[];
  bodyMd: string;
  /** null removes the figure, left out it stays as it is. */
  figure?: FigureSpec | null;
  now: Date;
}

class Refused extends Error {
  constructor(readonly code: StimulusEditFailure["code"]) {
    super(code);
  }
}

// Each edit leaves one new stimulus, made together with the teacher's new versions of its set, so
// every server instance counts the same rows. A generated stimulus has no such version.
async function editsInLastHour(tx: AnyDb, ownerId: string, now: Date): Promise<number> {
  const edited = tx
    .select({ id: questionVersions.id })
    .from(questionVersions)
    .where(
      and(
        eq(questionVersions.stimulusId, stimuli.id),
        eq(questionVersions.ownerId, stimuli.ownerId),
        eq(questionVersions.createdAt, stimuli.createdAt),
        eq(questionVersions.author, "teacher"),
        eq(questionVersions.changeKind, "edited"),
      ),
    );
  const row = (
    await tx
      .select({ n: count() })
      .from(stimuli)
      .where(
        and(
          eq(stimuli.ownerId, ownerId),
          gt(stimuli.createdAt, new Date(now.getTime() - 3_600_000)),
          exists(edited),
        ),
      )
  ).at(0);
  return row?.n ?? 0;
}

export async function editStimulus(
  db: AnyDb,
  input: StimulusEditInput,
): Promise<Result<{ stimulusId: string }, StimulusEditFailure>> {
  const { ownerId, stimulusId, now } = input;
  const bodyMd = input.bodyMd.trim();
  if (
    bodyMd === "" ||
    bodyMd.length > STIMULUS_BODY_MAX ||
    findInvalidMathSpans(bodyMd).length > 0
  ) {
    return err({ code: "invalid" });
  }
  try {
    return await db.transaction(async (rawTx) => {
      const tx = rawTx as unknown as AnyDb;
      // One edit of this teacher at a time, so two cannot both count themselves under the limit.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`stimulus_edit:${ownerId}`}, 0))`,
      );
      const stored = (
        await tx
          .select({ bodyMd: stimuli.bodyMd, figure: stimuli.figure })
          .from(stimuli)
          .where(and(eq(stimuli.id, stimulusId), eq(stimuli.ownerId, ownerId)))
          .limit(1)
      ).at(0);
      if (!stored) throw new Refused("notFound");

      // The set: the teacher's questions whose current version points at this stimulus. Those in
      // the trash go along, so a restore finds the set whole.
      const set = await tx
        .select({ question: questions, version: questionVersions })
        .from(questions)
        .innerJoin(
          questionVersions,
          and(
            eq(questionVersions.id, questions.currentVersionId),
            eq(questionVersions.ownerId, questions.ownerId),
          ),
        )
        .where(
          and(
            eq(questions.ownerId, ownerId),
            eq(questionVersions.stimulusId, stimulusId),
          ),
        )
        .orderBy(asc(questions.setPosition), asc(questions.id))
        .for("update", { of: questions });
      const visible = set.filter(({ question }) => question.deletedAt === null);
      if (visible.length === 0) throw new Refused("notFound");

      const seen = new Map(
        input.members.map((member) => [member.questionId, member.rowVersion]),
      );
      if (
        seen.size !== visible.length ||
        visible.some(({ question }) => seen.get(question.id) !== question.rowVersion)
      ) {
        throw new Refused("stale");
      }
      for (const { question } of set) {
        const request = { ownerId, requestId: question.generationRequestId };
        if (await requestStillRunning(tx, request)) throw new Refused("notReady");
        const mine = { ownerId, questionId: question.id };
        if (await findPendingRegeneration(tx, mine)) throw new Refused("regenerating");
      }

      const kept = readFigure(stored.figure);
      const figure = input.figure === undefined ? kept : input.figure;
      if (bodyMd === stored.bodyMd && JSON.stringify(figure) === JSON.stringify(kept)) {
        return ok({ stimulusId });
      }
      if ((await editsInLastHour(tx, ownerId, now)) >= STIMULUS_EDITS_PER_HOUR) {
        throw new Refused("hourlyLimit");
      }

      const findings = figure
        ? stimulusFindings(
            { body_md: bodyMd, figure: { spec: figure } },
            set.map(({ version }) => ({
              stem_md: version.stemMd,
              answer: version.answer,
            })),
          )
        : [];
      const next = await insertStimulus(tx, { ownerId, bodyMd, figure, now });

      for (const { question, version } of set) {
        const type = builtQuestionType(question.type);
        if (!type) throw new Refused("notFound");
        const open = withUncheckedPart(
          type,
          findings.length > 0 ? "ketidaksesuaian" : decideStatus([], "unknown").status,
        );
        const max = (
          await tx
            .select({ n: sql<number>`max(${questionVersions.versionNo})` })
            .from(questionVersions)
            .where(
              and(
                eq(questionVersions.questionId, question.id),
                eq(questionVersions.ownerId, ownerId),
              ),
            )
        ).at(0)?.n;
        const [created] = await tx
          .insert(questionVersions)
          .values({
            ...version,
            id: undefined,
            versionNo: (max ?? version.versionNo) + 1,
            author: "teacher",
            changeKind: "edited",
            stimulusId: next,
            // A new shared text is a new story: a picture drawn for the old one goes.
            ...(bodyMd === stored.bodyMd ? {} : { illustration: null, sceneWords: null }),
            verificationClaims: [],
            answerRules: null,
            verificationStatus: toDbStatus(open.status),
            generationRunId: null,
            createdAt: now,
          })
          .returning({ id: questionVersions.id });
        await copyVersionSources(tx, {
          ownerId,
          fromVersionId: version.id,
          toVersionId: created.id,
          now,
        });
        await insertVerificationRun(tx, {
          ownerId,
          versionId: created.id,
          verifierVersion: VERIFIER_VERSION,
          status: open.status,
          checks: [
            ...findings.map((finding) => ({
              type: finding.code,
              status: "fail",
              detail: finding.message,
            })),
            ...open.checks,
          ],
          crossCheck: null,
          now,
        });
        await tx
          .update(questions)
          .set({
            ...approvalAfterEdit(question, { id: created.id, status: open.status }, now),
            currentVersionId: created.id,
            rowVersion: sql`${questions.rowVersion} + 1`,
            updatedAt: now,
          })
          .where(and(eq(questions.id, question.id), eq(questions.ownerId, ownerId)));
      }
      return ok({ stimulusId: next });
    });
  } catch (error) {
    if (error instanceof Refused) return err({ code: error.code });
    throw error;
  }
}
