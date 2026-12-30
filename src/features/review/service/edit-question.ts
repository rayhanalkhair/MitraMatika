// A teacher's edit of a question: a new, immutable version (author teacher, kind edited), checked
// again before it is shown. The service connection does not enforce RLS and the `authenticated`
// role may not insert versions, so every statement names owner_id and the caller passes the
// service connection (the generation pipeline writes versions the same way).
import { figureProp, readFigure, type FigureSpec } from "@/features/figures/spec";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  claimSchema,
  decidingClaims,
  findPendingRegeneration,
  isRegenerationMarker,
  findInvalidMathSpans,
  insertVerificationRun,
  loadObjectiveCodes,
  toDbStatus,
  type AnyDb,
  type Claim,
} from "@/features/generation";
import {
  complexAnswer,
  figureFindings,
  matchingAnswer,
  responseLabel,
  isReviewableMatchingBody,
  isReviewableComplexChoiceBody,
  isReviewableEssayBody,
  isReviewableMcBody,
  isReviewableShortAnswerBody,
  isReviewableTwoTierBody,
  machineValueOf,
  piContext,
  readStoredBody,
  typeDef,
  versionSearchTexts,
  withUncheckedPart,
  type GeneratedQuestion,
  type MultipleChoiceQuestion,
  type QuestionBody,
  type ReviewableComplexChoiceBody,
  type ReviewableEssayBody,
  type ReviewableMatchingBody,
  type ReviewableMcBody,
  type ReviewableShortAnswerBody,
  type ReviewableTwoTierBody,
} from "@/features/question-types";
import {
  decideStatus,
  verifyClaims,
  VERIFIER_VERSION,
  type CrossCheckVerdict,
  type QuestionStatus,
} from "@/features/verification";
import { questions, questionVersions, stimuli, verificationRuns } from "@/lib/db/schema";
import {
  approvalAfterEdit,
  copyVersionSources,
  requestStillRunning,
} from "./version-support";
import { COGNITIVE_LEVELS } from "@/lib/question-types";
import { err, ok, type Result } from "@/lib/result";
import { buildSearchText } from "@/lib/search/search-text";
import type {
  ComplexChoiceEditInput,
  EditInput,
  EssayEditInput,
  MatchingEditInput,
  McEditInput,
  ShortAnswerEditInput,
  TwoTierEditInput,
} from "../schema/edit-input";

export type EditFailure =
  | { code: "notFound" | "stale" | "trashed" | "notReady" | "regenerating" }
  | { code: "invalid"; fields: string[] };

export interface EditSuccess {
  versionId: string;
  status: QuestionStatus;
}

// Rolls the transaction back when the guarded UPDATE finds the question already changed.
class StaleEdit extends Error {}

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

const keyText = (options: { label: string; textMd: string }[], key: string) =>
  options.find((option) => option.label === key)?.textMd.trim();

interface DraftedEdit {
  question: GeneratedQuestion;
  // The question's math changed: its claims and the second solve no longer describe it.
  mathChanged: boolean;
  machine: string;
  claims: Claim[];
}

type CurrentRow = typeof questionVersions.$inferSelect;
type Difficulty = "mudah" | "sedang" | "sulit";

const THOUSANDS = /(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?![\d.])/g;

const storedClaims = (raw: unknown): Claim[] =>
  (Array.isArray(raw) ? raw : []).flatMap((claim: unknown) => {
    const parsed = claimSchema.safeParse(claim);
    return parsed.success ? [parsed.data] : [];
  });

function draftMc(
  stored: ReviewableMcBody & { answerMachine: string },
  current: CurrentRow,
  content: McEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  const newKeyText = keyText(content.options, content.correctLabel);
  const mathChanged =
    figureChanged ||
    content.stemMd !== current.stemMd.trim() ||
    content.answerDisplayMd !== stored.answerDisplayMd.trim() ||
    newKeyText !== keyText(stored.options, stored.correctLabel);

  // The machine answer is never typed: it stays while the math stays, else it follows the key,
  // without the thousands dots a machine would read as a decimal point.
  const machine = mathChanged
    ? (newKeyText ?? "").replace(THOUSANDS, (number) => number.replace(/\./g, ""))
    : stored.answerMachine;
  const keyIndex = content.options.findIndex(
    (option) => option.label === content.correctLabel,
  );
  const claims = mathChanged
    ? []
    : storedClaims(current.verificationClaims).map((claim) =>
        claim.type === "choice_matches_answer"
          ? {
              ...claim,
              options: content.options.map((option) => option.textMd),
              markedIndex: keyIndex,
              answer: machine,
            }
          : claim,
      );
  return {
    mathChanged,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      // A note describes the value it was written for, so it follows that text; a rewritten
      // option has none, and the key never does (toVersion drops it).
      options: content.options.map((o) => {
        const note = stored.options.find(
          (old) => old.textMd.trim() === o.textMd,
        )?.mistakeMd;
        return {
          label: o.label,
          text_md: o.textMd,
          ...(note ? { mistake_md: note } : {}),
        };
      }),
      correctLabel: content.correctLabel,
      answer: { display_md: content.answerDisplayMd, machine },
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

function draftShortAnswer(
  stored: ReviewableShortAnswerBody & { answerMachine: string },
  current: CurrentRow,
  content: ShortAnswerEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  // The unit is part of the answer: "12 cm" and "12 m" are different questions' answers.
  const displayChanged = content.answerDisplayMd !== stored.answerDisplayMd.trim();
  const mathChanged =
    figureChanged ||
    content.stemMd !== current.stemMd.trim() ||
    displayChanged ||
    content.unit !== (stored.unit ?? "").trim();
  // The machine answer is never typed: it stays while the answer text stays, so a fix to the
  // stem or the unit cannot replace a value such as 10*pi with its rounded writing.
  const machine = displayChanged
    ? machineValueOf(content.answerDisplayMd, content.unit)
    : stored.answerMachine;
  const claims = (mathChanged ? [] : storedClaims(current.verificationClaims)).filter(
    (claim) => claim.type !== "choice_matches_answer",
  );
  return {
    mathChanged,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      hitungan: stored.hitungan,
      answer: {
        display_md: content.answerDisplayMd,
        machine,
        unit: content.unit === "" ? undefined : content.unit,
      },
      accepted: content.accepted,
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

function draftComplexChoice(
  stored: ReviewableComplexChoiceBody,
  current: CurrentRow,
  content: ComplexChoiceEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  const mathChanged =
    figureChanged ||
    content.stemMd !== current.stemMd.trim() ||
    content.statements.length !== stored.statements.length ||
    content.statements.some((s, i) => {
      const old = stored.statements[i];
      return s.textMd !== old.textMd.trim() || s.correct !== old.correct;
    });
  const claims = (mathChanged ? [] : storedClaims(current.verificationClaims)).filter(
    (claim) => claim.type === "statement_truth",
  );
  const statements = content.statements.map((s, index) => {
    // A note describes the statement it was written for, so it follows that text.
    const note = stored.statements.find(
      (old) => old.textMd.trim() === s.textMd,
    )?.mistakeMd;
    const claim = claims.find((candidate) => candidate.index === index);
    const check =
      claim?.expression !== undefined && claim.value !== undefined
        ? {
            expression: claim.expression,
            value: claim.value,
            ...(claim.relation ? { relation: claim.relation } : {}),
            ...(claim.variables ? { variables: claim.variables } : {}),
          }
        : undefined;
    return {
      text_md: s.textMd,
      correct: s.correct,
      ...(note ? { mistake_md: note } : {}),
      check,
    };
  });
  return {
    mathChanged,
    machine: complexAnswer(
      stored.variant,
      content.statements.map((s) => s.correct),
    ).machine,
    claims,
    question: {
      stem_md: content.stemMd,
      variant: stored.variant,
      statements,
      explanation_md: content.explanationMd,
      steps: content.steps,
      metadata: { difficulty },
    },
  };
}

function draftMatching(
  stored: ReviewableMatchingBody,
  current: CurrentRow,
  content: MatchingEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  const mathChanged =
    figureChanged ||
    content.stemMd !== current.stemMd.trim() ||
    content.premises.length !== stored.premises.length ||
    content.premises.some((premise, i) => {
      const old = stored.premises[i];
      return premise.textMd !== old.textMd.trim() || premise.response !== old.response;
    }) ||
    content.responses.length !== stored.responses.length ||
    content.responses.some((r, i) => r.textMd !== stored.responses[i].trim());
  const claims = (mathChanged ? [] : storedClaims(current.verificationClaims)).filter(
    (claim) => claim.type === "statement_truth",
  );
  const letters = content.responses.map((_, i) => responseLabel(i));
  return {
    mathChanged,
    machine: matchingAnswer(content.premises.map((p) => p.response)).machine,
    claims,
    question: {
      stem_md: content.stemMd,
      premises: content.premises.map((premise, index) => {
        const claim = claims.find((candidate) => candidate.index === index);
        return {
          text_md: premise.textMd,
          response: letters.indexOf(premise.response),
          check:
            claim?.expression !== undefined && claim.value !== undefined
              ? {
                  expression: claim.expression,
                  value: claim.value,
                  ...(claim.variables ? { variables: claim.variables } : {}),
                }
              : undefined,
        };
      }),
      responses: content.responses.map((r) => r.textMd),
      explanation_md: content.explanationMd,
      steps: content.steps,
      metadata: { difficulty },
    },
  };
}

function draftEssay(
  stored: ReviewableEssayBody & { answerMachine: string },
  current: CurrentRow,
  content: EssayEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  const mathChanged =
    figureChanged ||
    content.stemMd !== current.stemMd.trim() ||
    content.answerDisplayMd !== stored.answerDisplayMd.trim();
  // The final result is never typed; its claims describe it only while the math stays.
  const machine = stored.answerMachine;
  const claims = mathChanged ? [] : storedClaims(current.verificationClaims);
  return {
    mathChanged,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      answer: {
        display_md: content.answerDisplayMd,
        machine,
        unit: stored.unit ?? undefined,
      },
      key_points: content.keyPoints,
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

// The answer tier is edited like a pilihan ganda; the reasons sit beside it.
function draftTwoTier(
  stored: ReviewableTwoTierBody & { answerMachine: string },
  current: CurrentRow,
  content: TwoTierEditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit {
  const answer = draftMc(
    { ...stored, type: "multiple_choice" },
    current,
    { ...content, type: undefined },
    difficulty,
    figureChanged,
  );
  const reasonKeyChanged =
    keyText(content.reasonOptions, content.reasonLabel) !==
    keyText(stored.reason.options, stored.reason.correctLabel);
  return {
    ...answer,
    // The second solve judged the old reason.
    mathChanged: answer.mathChanged || reasonKeyChanged,
    question: {
      ...(answer.question as MultipleChoiceQuestion),
      reason: {
        correctLabel: content.reasonLabel,
        options: content.reasonOptions.map((o) => {
          const note = stored.reason.options.find(
            (old) => old.textMd.trim() === o.textMd,
          )?.mistakeMd;
          return {
            label: o.label,
            text_md: o.textMd,
            ...(note ? { mistake_md: note } : {}),
          };
        }),
      },
    },
  };
}

function draftEdit(
  stored: QuestionBody,
  current: CurrentRow,
  content: EditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
): DraftedEdit | null {
  const { answerMachine } = stored;
  if (answerMachine === null) return null;
  if (stored.type === "matching") {
    return content.type === "matching" && isReviewableMatchingBody(stored)
      ? draftMatching(stored, current, content, difficulty, figureChanged)
      : null;
  }
  if (stored.type === "two_tier") {
    return content.type === "two_tier" && isReviewableTwoTierBody(stored)
      ? draftTwoTier(
          { ...stored, answerMachine },
          current,
          content,
          difficulty,
          figureChanged,
        )
      : null;
  }
  if (stored.type === "essay") {
    return content.type === "essay" && isReviewableEssayBody(stored)
      ? draftEssay(
          { ...stored, answerMachine },
          current,
          content,
          difficulty,
          figureChanged,
        )
      : null;
  }
  if (stored.type === "complex_choice") {
    return content.type === "complex_choice" &&
      content.variant === stored.variant &&
      isReviewableComplexChoiceBody(stored)
      ? draftComplexChoice(stored, current, content, difficulty, figureChanged)
      : null;
  }
  if (stored.type === "short_answer") {
    return content.type === "short_answer" && isReviewableShortAnswerBody(stored)
      ? draftShortAnswer(
          { ...stored, answerMachine },
          current,
          content,
          difficulty,
          figureChanged,
        )
      : null;
  }
  return content.type === undefined && isReviewableMcBody(stored)
    ? draftMc({ ...stored, answerMachine }, current, content, difficulty, figureChanged)
    : null;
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
    now: Date;
  },
): Promise<Result<EditSuccess, EditFailure>> {
  const { ownerId, questionId, content, now } = input;
  try {
    return await db.transaction(async (tx): Promise<Result<EditSuccess, EditFailure>> => {
      const question = (
        await tx
          .select({
            type: questions.type,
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
      // The edit as a question of its own type; null when the content is not of that type.
      const edit =
        current && stored
          ? draftEdit(stored, current, content, difficulty, figureChanged)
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

      const { mathChanged, claims } = edit;
      const type = typeDef(stored.type);
      // The figure is checked again whatever changed: the text around it may have.
      const findings = [
        ...type.contentChecks(edit.question),
        ...(figure ? figureFindings({ ...edit.question, figure: { spec: figure } }) : []),
      ];
      // A question of a set may state the value of pi in its stimulus.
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
      const pi = piContext(edit.question, shared?.bodyMd);
      const verdict = verifyClaims(claims, pi);

      // The independent solver's verdict belongs to the math it solved: carried while the math is
      // unchanged (so a typo fix cannot turn a disagreement into "verified"), else unknown.
      let crossCheck: unknown = null;
      let crossVerdict: CrossCheckVerdict = "unknown";
      if (!mathChanged) {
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
      const open = withUncheckedPart(
        stored.type,
        findings.length > 0
          ? "ketidaksesuaian"
          : decideStatus(
              decidingClaims(stored.type, verdict.results, edit.machine),
              crossVerdict,
              pi !== undefined,
            ).status,
      );
      const status: QuestionStatus = open.status;

      const columns = type.toVersion(edit.question);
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
          // Rules describe the old answer: they follow only an unchanged one.
          answerRules: mathChanged ? null : current.answerRules,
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
        checks: [
          ...verdict.results.map((result) => ({
            type: result.claim.type,
            status: result.status,
            detail: result.detail,
          })),
          ...findings.map((finding) => ({
            type: finding.code,
            status: "fail",
            detail: finding.message,
          })),
          ...open.checks,
        ],
        crossCheck,
        now,
      });

      const approval = approvalAfterEdit(question, { id: version.id, status }, now);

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
