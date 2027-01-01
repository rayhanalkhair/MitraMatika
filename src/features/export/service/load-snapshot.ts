// Reads the content of the pinned versions for the document model. The structure, order, seed and
// scoring come from the approval snapshot (Task 5), so the documents and the approval hash read
// the same rows. The caller applies runAsUser (Ruling R1); every statement also names the owner.
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { err, ok, type Result } from "@/lib/result";
import {
  loadSnapshot,
  type ApprovalSnapshot,
  type AssessmentDb,
} from "@/features/assessments";
import { figureProp, readFigure } from "@/features/figures/spec";
import {
  isReviewableMatchingBody,
  readStoredBody,
  type QuestionBody,
} from "@/features/question-types";
import { parseAnswerRules } from "@/lib/answer-rules";
import { questions, questionVersions, stimuli } from "@/lib/db/schema";
import { readPicture } from "@/lib/illustration";
import { matchType } from "@/lib/match-type";
import type { ExportSnapshot, ExportVersion } from "./document-model";

function toExportVersion(body: QuestionBody): ExportVersion | null {
  return matchType<QuestionBody, ExportVersion | null>(body, {
    multiple_choice: (mc) => ({
      type: mc.type,
      stemMd: mc.stemMd,
      options: mc.options ?? [],
      correctLabel: mc.correctLabel,
      steps: mc.steps ?? [],
      explanationMd: mc.explanationMd,
    }),
    two_tier: (tiers) =>
      tiers.options === null || tiers.reason === null
        ? null
        : {
            type: tiers.type,
            stemMd: tiers.stemMd,
            options: tiers.options,
            correctLabel: tiers.correctLabel,
            reason: tiers.reason,
            steps: tiers.steps ?? [],
            explanationMd: tiers.explanationMd,
          },
    essay: (essay) =>
      essay.answerDisplayMd === null || essay.keyPoints === null
        ? null
        : {
            type: essay.type,
            stemMd: essay.stemMd,
            answerDisplayMd: essay.answerDisplayMd,
            keyPoints: essay.keyPoints,
            unit: essay.unit,
            steps: essay.steps ?? [],
            explanationMd: essay.explanationMd,
          },
    short_answer: (short) =>
      short.answerDisplayMd === null
        ? null
        : {
            type: short.type,
            stemMd: short.stemMd,
            hitungan: short.hitungan,
            answerDisplayMd: short.answerDisplayMd,
            unit: short.unit,
            accepted: short.accepted,
            steps: short.steps ?? [],
            explanationMd: short.explanationMd,
          },
    matching: (matching) =>
      isReviewableMatchingBody(matching)
        ? {
            type: matching.type,
            stemMd: matching.stemMd,
            premises: matching.premises,
            responses: matching.responses,
            steps: matching.steps,
            explanationMd: matching.explanationMd,
          }
        : null,
    complex_choice: (complex) =>
      complex.variant === null || complex.statements === null
        ? null
        : {
            type: complex.type,
            stemMd: complex.stemMd,
            variant: complex.variant,
            statements: complex.statements.map(({ textMd, correct }) => ({
              textMd,
              correct,
            })),
            steps: complex.steps ?? [],
            explanationMd: complex.explanationMd,
          },
  });
}

function rulesOf(version: ExportVersion, stored: unknown) {
  if (version.type !== "short_answer" && version.type !== "essay") return {};
  const answerRules = parseAnswerRules(stored);
  return answerRules ? { answerRules } : {};
}

function pictureOf(stored: unknown) {
  const picture = readPicture(stored);
  return picture ? { picture } : {};
}

/**
 * The owner's assessment with the content of every pinned version, draft or approved. `notFound`
 * for an unknown, foreign, trashed or malformed id; `missingVersion` when a pinned version cannot
 * be read (nothing is printed from a partial paper).
 */
export async function loadExportSnapshot(
  db: AssessmentDb,
  input: { ownerId: string; assessmentId: string },
): Promise<Result<ExportSnapshot, "notFound" | "missingVersion">> {
  const loaded = await loadSnapshot(db, input);
  if (!loaded) return err("notFound");
  if (!loaded.pinsComplete) return err("missingVersion");
  return loadVersions(db, { ownerId: input.ownerId, snapshot: loaded.snapshot });
}

/**
 * The content of every version the snapshot pins (the export job passes the snapshot the approval
 * gate returned, in the same transaction). `missingVersion` when one cannot be read.
 */
export async function loadVersions(
  db: AssessmentDb,
  input: { ownerId: string; snapshot: ApprovalSnapshot },
): Promise<Result<ExportSnapshot, "missingVersion">> {
  const { snapshot } = input;
  const versionIds = [
    ...new Set(
      snapshot.sections.flatMap((section) => section.items.map((item) => item.versionId)),
    ),
  ];
  const rows =
    versionIds.length === 0
      ? []
      : await db
          .select({
            id: questionVersions.id,
            type: questions.type,
            stemMd: questionVersions.stemMd,
            options: questionVersions.options,
            answer: questionVersions.answer,
            steps: questionVersions.steps,
            explanationMd: questionVersions.explanationMd,
            parts: questionVersions.parts,
            figure: questionVersions.figure,
            illustration: questionVersions.illustration,
            answerRules: questionVersions.answerRules,
            stimulusId: stimuli.id,
            stimulusBodyMd: stimuli.bodyMd,
            stimulusFigure: stimuli.figure,
          })
          .from(questionVersions)
          .innerJoin(
            questions,
            and(
              eq(questions.id, questionVersions.questionId),
              eq(questions.ownerId, questionVersions.ownerId),
            ),
          )
          .leftJoin(
            stimuli,
            and(
              eq(stimuli.id, questionVersions.stimulusId),
              eq(stimuli.ownerId, questionVersions.ownerId),
            ),
          )
          .where(
            and(
              eq(questionVersions.ownerId, input.ownerId),
              inArray(questionVersions.id, versionIds),
            ),
          );
  const versions = new Map<string, ExportVersion>();
  for (const row of rows) {
    // A type that is not built stays out, so the count below refuses the whole paper.
    const body = readStoredBody(row.type, row);
    const version = body ? toExportVersion(body) : null;
    // A figure that can no longer be read prints as none, as the screens show it.
    if (!version) continue;
    const stimulus =
      row.stimulusId === null
        ? undefined
        : {
            id: row.stimulusId,
            bodyMd: row.stimulusBodyMd ?? "",
            figure: readFigure(row.stimulusFigure),
          };
    versions.set(row.id, {
      ...version,
      ...rulesOf(version, row.answerRules),
      ...figureProp(row.figure),
      ...pictureOf(row.illustration),
      ...(stimulus ? { stimulus } : {}),
    });
  }
  if (versions.size !== versionIds.length) return err("missingVersion");
  return ok({ ...snapshot, versions });
}
