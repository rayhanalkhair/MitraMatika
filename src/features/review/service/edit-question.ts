// A teacher's edit of a question: a new, immutable version (author teacher, kind edited), checked
// again before it is shown. The service connection does not enforce RLS and the `authenticated`
// role may not insert versions, so every statement names owner_id and the caller passes the
// service connection (the generation pipeline writes versions the same way).
import { figureProp, readFigure, type FigureSpec } from "@/features/figures/spec";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  findPendingRegeneration,
  findInvalidMathSpans,
  insertVerificationRun,
  isRegenerationMarker,
  loadCurrentVersion,
  loadObjectiveCodes,
  toDbStatus,
  writtenVerdict,
  type AnyDb,
} from "@/features/generation";
import {
  isReviewableMatchingBody,
  isReviewableComplexChoiceBody,
  isReviewableEssayBody,
  isReviewableMcBody,
  isReviewableShortAnswerBody,
  isReviewableTwoTierBody,
  readStoredBody,
  typeDef,
  versionSearchTexts,
  type QuestionBody,
} from "@/features/question-types";
import {
  VERIFIER_VERSION,
  type CrossCheckVerdict,
  type QuestionStatus,
} from "@/features/verification";
import { questions, questionVersions, stimuli, verificationRuns } from "@/lib/db/schema";
import { readOverrideNote } from "./decision";
import {
  canonicalJson,
  checkDraft,
  draftEdit,
  followKey,
  solverFacts,
} from "./draft-question";
import { queueOwnCheck, withShownValue } from "./own-check";
import { disagreementSentence } from "./own-check-sentence";
import {
  approvalAfterEdit,
  copyVersionSources,
  requestStillRunning,
} from "./version-support";
import { COGNITIVE_LEVELS } from "@/lib/question-types";
import { err, ok, type Result } from "@/lib/result";
import { buildSearchText } from "@/lib/search/search-text";
import { parseAnswerRules, type AnswerRules } from "@/lib/answer-rules";
import type { EditInput } from "../schema/edit-input";

export type EditFailure =
  | { code: "notFound" | "stale" | "trashed" | "notReady" | "regenerating" }
  | { code: "invalidNote" }
  | { code: "findings"; findings: string[] }
  // `required`: the Pembahasan, which only an own question may leave empty.
  | { code: "invalid" | "required"; fields: string[] };

export interface EditSuccess {
  versionId: string;
  status: QuestionStatus;
}

type CurrentRow = typeof questionVersions.$inferSelect;

// Rolls the transaction back when the guarded UPDATE finds the question already changed.
class StaleEdit extends Error {}

// The longest solver value a run keeps; one of exactly this length may have been cut.
const STORED_VALUE_MAX = 100;

/**
 * The stored second solve judged under another rule, without asking the solver again. Null when
 * the run holds no whole value to judge and its verdict can stay.
 */
async function judgeAgain(
  tx: AnyDb,
  input: {
    ownerId: string;
    questionId: string;
    own: boolean;
    columns: { stemMd: string; options: unknown; answer: unknown; parts?: unknown };
    claims: unknown;
    rules: AnswerRules | null;
    rulesBefore: AnswerRules | null;
    crossCheck: unknown;
  },
) {
  const { ownerId, questionId, columns, claims, rules } = input;
  const before = input.crossCheck as Record<string, unknown> | null;
  const value = before?.machine;
  if (typeof value !== "string") return null;
  if (value.length >= STORED_VALUE_MAX) {
    // An agreement may have come from the rounding that is gone.
    return before?.verdict === "agree" && input.rulesBefore?.exactness.kind === "round"
      ? {
          verdict: "unknown" as const,
          crossCheck: { ...before, verdict: "unknown" },
          checks: [],
        }
      : null;
  }
  const current = await loadCurrentVersion(tx, { ownerId, questionId });
  if (!current) return null;
  const next = {
    ...current,
    stemMd: columns.stemMd,
    options: columns.options as typeof current.options,
    answer: columns.answer as typeof current.answer,
    parts: columns.parts,
    claims,
    answerRules: rules,
  };
  const version = input.own ? withShownValue(next) : next;
  const verdict = writtenVerdict(value, version);
  const sentence =
    input.own && verdict === "disagree"
      ? disagreementSentence(version, { machine: value })
      : null;
  const kept = { ...before };
  delete kept.sentence;
  return {
    verdict,
    crossCheck: { ...kept, verdict, ...(sentence ? { sentence } : {}) },
    checks: sentence ? [{ type: "cross_check", status: "fail", detail: sentence }] : [],
  };
}

// Every field that holds math, in the order the form lists them, as the path the form uses.
function mathFields(content: EditInput): [string, string][] {
  const rows = (name: string, list: { textMd: string }[]) =>
    list.map((row, i): [string, string] => [`${name}.${String(i)}.textMd`, row.textMd]);
  return [
    ["stemMd", content.stemMd],
    ...(content.type === undefined || content.type === "two_tier"
      ? rows("options", content.options)
      : []),
    ...(content.type === "two_tier" ? rows("reasonOptions", content.reasonOptions) : []),
    ...(content.type === "complex_choice"
      ? rows("statements", content.statements)
      : content.type === "matching"
        ? [...rows("premises", content.premises), ...rows("responses", content.responses)]
        : [["answerDisplayMd", content.answerDisplayMd] satisfies [string, string]]),
    ...(content.type === "essay"
      ? [["keyPoints", content.keyPoints.join("\n")] satisfies [string, string]]
      : []),
    ...(content.type === "short_answer"
      ? [
          ["unit", content.unit] satisfies [string, string],
          ["accepted", content.accepted.join("; ")] satisfies [string, string],
        ]
      : []),
    ...(content.type === "essay"
      ? [["unit", content.unit ?? ""] satisfies [string, string]]
      : []),
    ["explanationMd", content.explanationMd],
    ...content.steps.map((step, i): [string, string] => [`steps.${String(i)}`, step]),
  ];
}

/** Paths of the fields whose `$...$` math does not parse (empty when all of it does). */
export function findInvalidEditFields(content: EditInput): string[] {
  return mathFields(content)
    .filter(([, text]) => findInvalidMathSpans(text).length > 0)
    .map(([path]) => path);
}

/** The text with its spacing evened out: a new line break is not a new story. */
const words = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Saves `content` as the next version of the question and re-checks it: the stored claims are kept
 * only while the question's math (stem, key option, final answer) is unchanged, since they describe
 * that math; the structural checks always run. Rules for the approval:
 * - an approved question that is not in the bank goes back to draft (an approval never carries
 *   over to different content);
 * - a banked question stays banked on the new version unless the checks find a mismatch, in which
 *   case it leaves the bank and goes back to review as a draft (VER-07).
 * Expected refusals come back as `err`; the row lock plus the guarded UPDATE is the optimistic lock.
 */
export async function editQuestion(
  db: AnyDb,
  input: {
    ownerId: string;
    questionId: string;
    expectedRowVersion: number;
    content: EditInput;
    /** The figure to store: null removes it, left out it stays as it is. */
    figure?: FigureSpec | null;
    /** Why the teacher saves an own question the checks contradict. */
    note?: string;
    now: Date;
  },
): Promise<Result<EditSuccess, EditFailure>> {
  const { ownerId, questionId, now } = input;
  try {
    return await db.transaction(async (tx): Promise<Result<EditSuccess, EditFailure>> => {
      const question = (
        await tx
          .select({
            type: questions.type,
            origin: questions.origin,
            currentVersionId: questions.currentVersionId,
            rowVersion: questions.rowVersion,
            status: questions.status,
            bankedAt: questions.bankedAt,
            deletedAt: questions.deletedAt,
            topicId: questions.topicId,
            difficulty: questions.difficulty,
            generationRequestId: questions.generationRequestId,
          })
          .from(questions)
          .where(and(eq(questions.id, questionId), eq(questions.ownerId, ownerId)))
          .limit(1)
          .for("update")
      ).at(0);
      if (!question?.currentVersionId) return err<EditFailure>({ code: "notFound" });
      if (question.deletedAt !== null) return err<EditFailure>({ code: "trashed" });
      // The pipeline may still verify or regenerate this question: wait for the job to finish.
      if (
        await requestStillRunning(tx, {
          ownerId,
          requestId: question.generationRequestId,
        })
      ) {
        return err<EditFailure>({ code: "notReady" });
      }
      // A regeneration of this question would put its new version on top of the edit.
      if (await findPendingRegeneration(tx, { ownerId, questionId })) {
        return err<EditFailure>({ code: "regenerating" });
      }
      if (question.rowVersion !== input.expectedRowVersion) {
        return err<EditFailure>({ code: "stale" });
      }

      const own = question.origin === "manual";
      const content = own ? followKey(input.content) : input.content;
      if (!own && content.explanationMd === "") {
        return err<EditFailure>({ code: "required", fields: ["explanationMd"] });
      }
      const fields = findInvalidEditFields(content);
      if (fields.length > 0) return err<EditFailure>({ code: "invalid", fields });

      const current = (
        await tx
          .select()
          .from(questionVersions)
          .where(
            and(
              eq(questionVersions.id, question.currentVersionId),
              eq(questionVersions.questionId, questionId),
              eq(questionVersions.ownerId, ownerId),
            ),
          )
          .limit(1)
      ).at(0);
      const stored = current ? readStoredBody(question.type, current) : null;
      const difficulty =
        (["mudah", "sedang", "sulit"] as const).find(
          (value) => value === question.difficulty,
        ) ?? "sedang";
      // A stored figure that cannot be read stays as it is unless a new one replaces it.
      const kept = readFigure(current?.figure);
      const figure = input.figure === undefined ? kept : input.figure;
      const figureChanged =
        input.figure !== undefined && JSON.stringify(figure) !== JSON.stringify(kept);
      // Only the written types send a rule; left out, the stored value stays as it is.
      const sent =
        content.type === "short_answer" || content.type === "essay"
          ? content.answerRules
          : undefined;
      const answerRules = sent === undefined ? current?.answerRules : sent;
      const rules = parseAnswerRules(answerRules);
      // The edit as a question of its own type; null when the content is not of that type.
      const edit =
        current && stored
          ? draftEdit(stored, current, content, difficulty, figureChanged, rules)
          : null;
      if (!current || !stored || !edit) return err<EditFailure>({ code: "notFound" });

      const nextNo =
        ((
          await tx
            .select({ n: sql<number>`max(${questionVersions.versionNo})` })
            .from(questionVersions)
            .where(
              and(
                eq(questionVersions.questionId, questionId),
                eq(questionVersions.ownerId, ownerId),
              ),
            )
        ).at(0)?.n ?? current.versionNo) + 1;

      const { mathChanged } = edit;
      const type = typeDef(stored.type);
      const shared = current.stimulusId
        ? (
            await tx
              .select({ bodyMd: stimuli.bodyMd })
              .from(stimuli)
              .where(
                and(eq(stimuli.id, current.stimulusId), eq(stimuli.ownerId, ownerId)),
              )
          ).at(0)
        : undefined;

      const columns = type.toVersion(edit.question);
      // The independent solver's verdict belongs to the math it solved: carried while the math is
      // unchanged (so a typo fix cannot turn a disagreement into "verified"), else unknown. An own
      // question is solved again as soon as anything the solver was shown or judged by changes, so
      // that a repair is heard.
      // A rounding typed over its exact value is the same answer to the solver.
      const shown = edit.restated ? { ...columns, answer: current.answer } : columns;
      const solvedAgain =
        mathChanged || (own && solverFacts(shown) !== solverFacts(current));
      let crossCheck: unknown = null;
      let crossVerdict: CrossCheckVerdict = "unknown";
      if (!solvedAgain) {
        const runs = await tx
          .select({ crossCheck: verificationRuns.crossCheck })
          .from(verificationRuns)
          .where(
            and(
              eq(verificationRuns.questionVersionId, current.id),
              eq(verificationRuns.ownerId, ownerId),
            ),
          )
          .orderBy(asc(verificationRuns.createdAt), asc(verificationRuns.id));
        const prior = runs.filter((run) => !isRegenerationMarker(run.crossCheck)).at(-1);
        const priorVerdict = (prior?.crossCheck as { verdict?: unknown } | null)?.verdict;
        if (
          priorVerdict === "agree" ||
          priorVerdict === "disagree" ||
          priorVerdict === "unknown"
        ) {
          crossCheck = prior?.crossCheck ?? null;
          crossVerdict = priorVerdict;
        }
      }
      const rulesBefore = parseAnswerRules(current.answerRules);
      const ruleChanged = canonicalJson(rules) !== canonicalJson(rulesBefore);
      const judged =
        ruleChanged && crossCheck !== null
          ? await judgeAgain(tx, {
              ownerId,
              questionId,
              own,
              columns,
              claims: edit.claims,
              rules,
              rulesBefore,
              crossCheck,
            })
          : null;
      if (judged) ({ crossCheck, verdict: crossVerdict } = judged);
      const { status, checks, contradictions } = checkDraft(stored.type, edit, {
        figure,
        stimulusMd: shared?.bodyMd,
        crossVerdict,
        rules,
      });
      // A generated question goes back to review; an own one has no review page to go to.
      const needsNote = own && status === "ketidaksesuaian";
      const note = needsNote ? readOverrideNote(input.note) : null;
      if (needsNote && input.note === undefined) {
        return err<EditFailure>({ code: "findings", findings: contradictions });
      }
      if (needsNote && note === null) return err<EditFailure>({ code: "invalidNote" });

      // A picture belongs to the story it was drawn for: it goes with a changed text.
      const storyChanged = words(columns.stemMd) !== words(current.stemMd);
      const [version] = await tx
        .insert(questionVersions)
        .values({
          ownerId,
          questionId,
          versionNo: nextNo,
          author: "teacher",
          changeKind: "edited",
          difficulty: current.difficulty,
          ...columns,
          // The stimulus is not part of this form: it stays with the question.
          figure: figureChanged ? figure : current.figure,
          illustration: storyChanged ? null : current.illustration,
          // The scene words described the old story too.
          sceneWords: storyChanged ? null : current.sceneWords,
          stimulusId: current.stimulusId,
          answerRules,
          verificationStatus: toDbStatus(status),
          generationRunId: null,
          createdAt: now,
        })
        .returning({ id: questionVersions.id });

      await copyVersionSources(tx, {
        ownerId,
        fromVersionId: current.id,
        toVersionId: version.id,
        now,
      });

      await insertVerificationRun(tx, {
        ownerId,
        versionId: version.id,
        verifierVersion: VERIFIER_VERSION,
        status,
        checks: [...checks, ...(judged?.checks ?? [])],
        crossCheck,
        now,
      });

      const approval =
        note === null
          ? approvalAfterEdit(question, { id: version.id, status }, now)
          : {
              approvedVersionId: version.id,
              approvedAt: now,
              approvalOverride: { note, versionId: version.id, at: now.toISOString() },
            };

      const updated = await tx
        .update(questions)
        .set({
          ...approval,
          // The level belongs to the question, not to a version.
          ...(content.level === undefined ? {} : { cognitiveLevel: content.level }),
          currentVersionId: version.id,
          searchText: buildSearchText({
            texts: versionSearchTexts(question.type, columns),
            objectiveCodes: await loadObjectiveCodes(tx, question.topicId),
          }),
          rowVersion: sql`${questions.rowVersion} + 1`,
          updatedAt: now,
        })
        .where(
          and(
            eq(questions.id, questionId),
            eq(questions.ownerId, ownerId),
            eq(questions.rowVersion, input.expectedRowVersion),
            eq(questions.currentVersionId, current.id),
          ),
        )
        .returning({ id: questions.id });
      if (updated.length === 0) throw new StaleEdit();
      if (own) await queueOwnCheck(tx, { ownerId, questionId, now });

      return ok<EditSuccess>({ versionId: version.id, status });
    });
  } catch (error) {
    if (error instanceof StaleEdit) return err<EditFailure>({ code: "stale" });
    throw error;
  }
}

export interface EditableQuestion {
  // Shown with the stem and edited beside it.
  figure?: FigureSpec;
  questionId: string;
  versionId: string;
  versionNo: number;
  rowVersion: number;
  // Approved now: saving an edit sends it back to review unless it is in the bank.
  approved: boolean;
  banked: boolean;
  /** Written by the teacher: the Pembahasan is optional. */
  own?: true;
  content: EditInput;
  // The stimulus of its set, shown beside the editor (edited on the review page).
  stimulus?: { bodyMd: string; figure: FigureSpec | null };
}

/** The current version of an owned, non-trashed question in the shape the editor works on. */
export async function getEditableQuestion(
  db: AnyDb,
  input: { ownerId: string; questionId: string },
): Promise<EditableQuestion | null> {
  const row = (
    await db
      .select({
        version: questionVersions,
        type: questions.type,
        origin: questions.origin,
        rowVersion: questions.rowVersion,
        status: questions.status,
        bankedAt: questions.bankedAt,
        cognitiveLevel: questions.cognitiveLevel,
        stimulusBodyMd: stimuli.bodyMd,
        stimulusFigure: stimuli.figure,
      })
      .from(questions)
      .innerJoin(
        questionVersions,
        and(
          eq(questionVersions.id, questions.currentVersionId),
          eq(questionVersions.ownerId, questions.ownerId),
        ),
      )
      .leftJoin(
        stimuli,
        and(
          eq(stimuli.id, questionVersions.stimulusId),
          eq(stimuli.ownerId, questions.ownerId),
        ),
      )
      .where(
        and(
          eq(questions.id, input.questionId),
          eq(questions.ownerId, input.ownerId),
          sql`${questions.deletedAt} is null`,
        ),
      )
      .limit(1)
  ).at(0);
  const stored = row ? readStoredBody(row.type, row.version) : null;
  const content = row && stored ? editableContent(stored, row) : null;
  if (!row || !content) return null;
  return {
    questionId: input.questionId,
    versionId: row.version.id,
    versionNo: row.version.versionNo,
    rowVersion: row.rowVersion,
    approved: row.status === "approved",
    banked: row.status === "approved" && row.bankedAt !== null,
    ...(row.origin === "manual" ? { own: true as const } : {}),
    ...figureProp(row.version.figure),
    ...(row.stimulusBodyMd === null
      ? {}
      : {
          stimulus: {
            bodyMd: row.stimulusBodyMd,
            figure: readFigure(row.stimulusFigure),
          },
        }),
    content,
  };
}

// The stored version in the shape the editor of its type works on; null when it cannot be edited.
function editableContent(
  stored: QuestionBody,
  row: { version: CurrentRow; cognitiveLevel: string | null },
): EditInput | null {
  if (stored.answerMachine === null) return null;
  const common = {
    stemMd: row.version.stemMd,
    explanationMd: row.version.explanationMd,
    level: COGNITIVE_LEVELS.find((level) => level === row.cognitiveLevel) ?? null,
  };
  if (stored.type === "matching") {
    return isReviewableMatchingBody(stored)
      ? {
          ...common,
          type: stored.type,
          premises: stored.premises.map(({ textMd, response }) => ({ textMd, response })),
          responses: stored.responses.map((textMd) => ({ textMd })),
          steps: stored.steps,
        }
      : null;
  }
  if (stored.type === "two_tier") {
    return isReviewableTwoTierBody(stored)
      ? {
          ...common,
          type: stored.type,
          options: stored.options.map(({ label, textMd }) => ({ label, textMd })),
          correctLabel: stored.correctLabel,
          reasonOptions: stored.reason.options.map(({ label, textMd }) => ({
            label,
            textMd,
          })),
          reasonLabel: stored.reason.correctLabel,
          answerDisplayMd: stored.answerDisplayMd,
          steps: stored.steps,
        }
      : null;
  }
  if (stored.type === "essay") {
    return isReviewableEssayBody(stored)
      ? {
          ...common,
          type: stored.type,
          answerDisplayMd: stored.answerDisplayMd,
          keyPoints: stored.keyPoints,
          steps: stored.steps,
          unit: stored.unit ?? "",
          answerRules: parseAnswerRules(row.version.answerRules),
        }
      : null;
  }
  if (stored.type === "complex_choice") {
    return isReviewableComplexChoiceBody(stored)
      ? {
          ...common,
          type: stored.type,
          variant: stored.variant,
          statements: stored.statements.map(({ textMd, correct }) => ({
            textMd,
            correct,
          })),
          steps: stored.steps,
        }
      : null;
  }
  if (stored.type === "short_answer") {
    return isReviewableShortAnswerBody(stored)
      ? {
          ...common,
          type: stored.type,
          answerDisplayMd: stored.answerDisplayMd,
          unit: stored.unit ?? "",
          accepted: stored.accepted,
          steps: stored.steps,
          answerRules: parseAnswerRules(row.version.answerRules),
        }
      : null;
  }
  return isReviewableMcBody(stored)
    ? {
        ...common,
        // The editor works on label and text; a save carries the mistake notes over itself.
        options: stored.options.map(({ label, textMd }) => ({ label, textMd })),
        correctLabel: stored.correctLabel,
        answerDisplayMd: stored.answerDisplayMd,
        steps: stored.steps,
      }
    : null;
}
