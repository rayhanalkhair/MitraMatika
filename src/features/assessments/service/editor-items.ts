// The items of an assessment resolved to what the editor shows: the PINNED version's content plus
// the state of the question now. Nothing here reads the machine answer or the verification detail.
import { figureProp, readFigure, type FigureSpec } from "@/features/figures/spec";
import "server-only";
import { and, asc, eq } from "drizzle-orm";
import {
  readStoredBody,
  responseLabel,
  statementLabel,
  type OptionLabel,
  type QuestionBody,
} from "@/features/question-types";
import { parseAnswerRules, type AnswerRules } from "@/lib/answer-rules";
import { pictureView } from "@/lib/illustration";
import { matchType } from "@/lib/match-type";
import { assessmentItems, questions, questionVersions, stimuli } from "@/lib/db/schema";
import type { AssessmentDb } from "./lock";

export type ItemState = "ok" | "trashed" | "unbanked" | "pending";

export interface EditorItem {
  itemId: string;
  sectionId: string;
  questionId: string;
  versionId: string;
  versionNo: number;
  points: number;
  difficulty: "mudah" | "sedang" | "sulit";
  stemMd: string;
  figure?: FigureSpec;
  // A decorative picture, read through the app's own route.
  illustration?: { src: string; alt: string; width: number; height: number };
  // The stimulus of the pinned version: its set is shown, moved and printed as one block.
  stimulus?: { id: string; bodyMd: string; figure: FigureSpec | null };
  options: { label: OptionLabel; textMd: string }[];
  correctLabel: OptionLabel | null;
  // An isian singkat has no options: its answer, else null.
  shortAnswerMd: string | null;
  // A PG kompleks: its statements (or options to choose from) and its key.
  complex?: { answerMd: string; statements: { label: string; textMd: string }[] };
  // A menjodohkan: its numbered premises, lettered responses and pairs.
  matching?: {
    answerMd: string;
    premises: { label: string; textMd: string }[];
    responses: { label: string; textMd: string }[];
  };
  // An uraian: its model answer.
  essayAnswerMd?: string;
  // How the answer of an isian singkat or uraian is judged, and the unit it is asked in.
  answerRule?: { rules: AnswerRules; unit: string | null };
  // A two-tier question: the reasons under its options, and which of them is right.
  reason?: {
    options: { label: OptionLabel; textMd: string }[];
    correctLabel: OptionLabel;
  };
  /**
   * `trashed`: the question is in the trash. `unbanked`: it left the bank. `pending`: it is in the
   * bank but its newer version waits for its check.
   */
  state: ItemState;
  /** The question's current version differs from the pinned one. */
  newerVersionAvailable: boolean;
  /** The teacher may move the item to the current version (newer, and the question is in the bank). */
  canUpdate: boolean;
}

export interface EditorSection {
  id: string;
  title: string;
  items: EditorItem[];
}

type KeyedOptions = Pick<
  EditorItem,
  | "options"
  | "correctLabel"
  | "shortAnswerMd"
  | "complex"
  | "essayAnswerMd"
  | "matching"
  | "reason"
>;

// What the editor lists under the stem. Nothing for content that cannot be read or a type that is
// not built.
function keyedOptions(body: QuestionBody | null): KeyedOptions {
  const none: KeyedOptions = { options: [], correctLabel: null, shortAnswerMd: null };
  if (!body) return none;
  return matchType<QuestionBody, KeyedOptions>(body, {
    multiple_choice: (mc) =>
      mc.options && mc.correctLabel
        ? { options: mc.options, correctLabel: mc.correctLabel, shortAnswerMd: null }
        : none,
    short_answer: (short) => ({ ...none, shortAnswerMd: short.answerDisplayMd }),
    essay: (essay) =>
      essay.answerDisplayMd === null
        ? none
        : { ...none, essayAnswerMd: essay.answerDisplayMd },
    two_tier: (tiers) =>
      tiers.options && tiers.correctLabel && tiers.reason
        ? {
            options: tiers.options,
            correctLabel: tiers.correctLabel,
            shortAnswerMd: null,
            reason: tiers.reason,
          }
        : none,
    matching: ({ premises, responses, answerDisplayMd }) =>
      premises === null || responses === null || answerDisplayMd === null
        ? none
        : {
            ...none,
            matching: {
              answerMd: answerDisplayMd,
              premises: premises.map((premise, index) => ({
                label: String(index + 1),
                textMd: premise.textMd,
              })),
              responses: responses.map((textMd, index) => ({
                label: responseLabel(index),
                textMd,
              })),
            },
          },
    complex_choice: (complex) => {
      const { variant, statements, answerDisplayMd } = complex;
      if (variant === null || statements === null || answerDisplayMd === null)
        return none;
      return {
        ...none,
        complex: {
          answerMd: answerDisplayMd,
          statements: statements.map((statement, index) => ({
            label: statementLabel(variant, index),
            textMd: statement.textMd,
          })),
        },
      };
    },
  });
}

function answerRuleOf(
  body: QuestionBody | null,
  stored: unknown,
): Pick<EditorItem, "answerRule"> {
  if (body?.type !== "short_answer" && body?.type !== "essay") return {};
  const rules = parseAnswerRules(stored);
  return rules ? { answerRule: { rules, unit: body.unit } } : {};
}

const DIFFICULTIES = ["mudah", "sedang", "sulit"] as const;

/** All items of one assessment, section by section in order. */
export async function loadItems(
  tx: AssessmentDb,
  input: { ownerId: string; assessmentId: string },
): Promise<EditorItem[]> {
  const rows = await tx
    .select({
      itemId: assessmentItems.id,
      sectionId: assessmentItems.sectionId,
      questionId: assessmentItems.questionId,
      versionId: assessmentItems.questionVersionId,
      points: assessmentItems.points,
      versionNo: questionVersions.versionNo,
      type: questions.type,
      explanationMd: questionVersions.explanationMd,
      steps: questionVersions.steps,
      stemMd: questionVersions.stemMd,
      options: questionVersions.options,
      answer: questionVersions.answer,
      answerRules: questionVersions.answerRules,
      parts: questionVersions.parts,
      figure: questionVersions.figure,
      illustration: questionVersions.illustration,
      stimulusId: stimuli.id,
      stimulusBodyMd: stimuli.bodyMd,
      stimulusFigure: stimuli.figure,
      difficulty: questionVersions.difficulty,
      status: questions.status,
      bankedAt: questions.bankedAt,
      deletedAt: questions.deletedAt,
      approvedVersionId: questions.approvedVersionId,
      currentVersionId: questions.currentVersionId,
    })
    .from(assessmentItems)
    .innerJoin(
      questionVersions,
      and(
        eq(questionVersions.id, assessmentItems.questionVersionId),
        eq(questionVersions.ownerId, assessmentItems.ownerId),
      ),
    )
    .innerJoin(
      questions,
      and(
        eq(questions.id, assessmentItems.questionId),
        eq(questions.ownerId, assessmentItems.ownerId),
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
        eq(assessmentItems.assessmentId, input.assessmentId),
        eq(assessmentItems.ownerId, input.ownerId),
      ),
    )
    .orderBy(asc(assessmentItems.sortOrder), asc(assessmentItems.id));

  return rows.map((row): EditorItem => {
    const banked =
      row.status === "approved" &&
      row.bankedAt !== null &&
      row.approvedVersionId !== null;
    const state: ItemState =
      row.deletedAt !== null
        ? "trashed"
        : !banked
          ? "unbanked"
          : row.approvedVersionId === row.currentVersionId
            ? "ok"
            : "pending";
    const newer = row.currentVersionId !== null && row.currentVersionId !== row.versionId;
    const body = readStoredBody(row.type, row);
    return {
      itemId: row.itemId,
      sectionId: row.sectionId,
      questionId: row.questionId,
      versionId: row.versionId,
      versionNo: row.versionNo,
      points: Number(row.points),
      difficulty: DIFFICULTIES.find((value) => value === row.difficulty) ?? "sedang",
      stemMd: row.stemMd,
      ...figureProp(row.figure),
      ...pictureView(row.versionId, row.illustration),
      ...(row.stimulusId === null
        ? {}
        : {
            stimulus: {
              id: row.stimulusId,
              bodyMd: row.stimulusBodyMd ?? "",
              figure: readFigure(row.stimulusFigure),
            },
          }),
      ...keyedOptions(body),
      ...answerRuleOf(body, row.answerRules),
      state,
      newerVersionAvailable: newer,
      canUpdate: newer && state === "ok",
    };
  });
}
