import { figureProp, readFigure, type FigureSpec } from "@/features/figures/spec";
import { and, eq, inArray } from "drizzle-orm";
import { teacherSourceAnchor } from "@/features/curriculum";
import {
  isReviewableComplexChoiceBody,
  isReviewableEssayBody,
  isReviewableMcBody,
  isReviewableShortAnswerBody,
  isReviewableMatchingBody,
  isReviewableTwoTierBody,
  type MatchingPremise,
  readStoredBody,
  type ComplexBodyStatement,
  type ComplexVariant,
  type McOption,
  type OptionLabel,
  type QuestionBody,
} from "@/features/question-types";
import { matchType } from "@/lib/match-type";
import { parseAnswerRules, type AnswerRules } from "@/lib/answer-rules";
import { COGNITIVE_LEVELS, type CognitiveLevel } from "@/lib/question-types";
import {
  generationRequests,
  questions,
  questionVersions,
  stimuli,
} from "@/lib/db/schema";
import {
  questionsAwaitingPicture,
  questionsFromCurriculum,
  type AnyDb,
} from "@/features/generation";
import { picturesAvailable } from "@/lib/ai/illustration";
import { sceneWordsFor } from "@/lib/scene-words";
import { pictureView, readPictureSkips, type PictureSkips } from "@/lib/illustration";
import { generationParamsSchema } from "@/features/generation";
import { getRequestTraces, type QuestionTrace } from "@/features/generation";

export interface ReviewCheck {
  type:
    | "numeric_eval"
    | "expression_equivalent"
    | "equation_solution"
    | "choice_matches_answer"
    | "statement_truth"
    // The independent solver got another answer (own questions).
    | "cross_check"
    | "other";
  status: "pass" | "fail" | "unsupported";
  detail: string;
}

/** The part of a question that depends on its type. */
export type ReviewTypeContent =
  | { type: "multiple_choice"; options: McOption[]; correctLabel: OptionLabel }
  | {
      type: "short_answer";
      // The student writes the working.
      hitungan: boolean;
      unit: string | null;
      // Other ways to write the answer that count.
      accepted: string[];
      // How the answer is judged; absent on a question without a readable rule.
      answerRules?: AnswerRules;
    }
  | {
      type: "complex_choice";
      variant: ComplexVariant;
      // The options of a multi_select, the statements of the other variants.
      statements: ComplexBodyStatement[];
    }
  // The model answer is the question's answer.
  | {
      type: "essay";
      keyPoints: string[];
      unit?: string | null;
      answerRules?: AnswerRules;
    }
  // The pairs are the question's answer.
  | { type: "matching"; premises: MatchingPremise[]; responses: string[] }
  | {
      type: "two_tier";
      options: McOption[];
      correctLabel: OptionLabel;
      reason: { options: McOption[]; correctLabel: OptionLabel };
    };

export interface ReviewStimulus {
  id: string;
  bodyMd: string;
  figure: FigureSpec | null;
}

export type ReviewQuestion = ReviewCommon & ReviewTypeContent;
export type ReviewMcQuestion = Extract<ReviewQuestion, { type: "multiple_choice" }>;
export type ReviewShortAnswerQuestion = Extract<ReviewQuestion, { type: "short_answer" }>;
export type ReviewComplexChoiceQuestion = Extract<
  ReviewQuestion,
  { type: "complex_choice" }
>;

export type ReviewEssayQuestion = Extract<ReviewQuestion, { type: "essay" }>;

export type ReviewMatchingQuestion = Extract<ReviewQuestion, { type: "matching" }>;

export type ReviewTwoTierQuestion = Extract<ReviewQuestion, { type: "two_tier" }>;

interface ReviewCommon {
  questionId: string;
  versionId: string;
  versionNo: number;
  rowVersion: number;
  decision: "draft" | "approved" | "rejected";
  /** Written by the teacher, not generated. */
  own?: true;
  // True when a teacher override note exists; the note itself is never selected.
  override: boolean;
  // In the bank: banked_at is set AND the approval still matches the current version.
  banked: boolean;
  difficulty: "mudah" | "sedang" | "sulit";
  // The thinking level; none on questions written before levels.
  level?: CognitiveLevel | null;
  stemMd: string;
  // Drawn by code from this spec; absent on a question without one.
  figure?: FigureSpec | null;
  // A decorative picture (D-053), read through the app's own route.
  illustration?: { src: string; alt: string; width: number; height: number };
  // An edit of the story left the picture behind: the card says so.
  pictureRemoved?: true;
  // Only where the teacher may ask for one: whether it can be drawn, the job still drawing it,
  // and whether today's cap is used up.
  pictureOptions?: { canDraw: boolean; pendingJobId: string | null; atLimit?: true };
  // The shared stimulus of its set; absent on a question of its own.
  stimulus?: ReviewStimulus;
  // A version of the history written under an earlier stimulus: `stimulus` is the current one.
  stimulusReplaced?: boolean;
  answerDisplayMd: string;
  explanationMd: string;
  steps: string[];
  // Material citations: "Sumber: <title>, hal. <page>" linking to the page viewer (`href`) while
  // the material is live; `title` null means the material was deleted for good.
  sources: { title: string | null; page: number | null; href: string | null }[];
  verification: {
    status:
      "terverifikasi" | "dicek_silang" | "belum_dapat_diverifikasi" | "ketidaksesuaian";
    checked: boolean;
    checks: ReviewCheck[];
    crossCheck: "agree" | "disagree" | "unknown" | null;
    regenerated: boolean;
    regenerationFailed: boolean;
  };
}

export interface RequestReview {
  requested: number;
  curriculum: {
    versionCode: string;
    versionTitle: string;
    elementCode: string;
    elementName: string;
    topicTitle: string;
    objectives: { code: string; text: string }[];
    sourceAnchor: string | null;
  } | null;
  questions: ReviewQuestion[];
  // What was skipped of the pictures the request asked for.
  pictureSkips?: PictureSkips;
}

const CHECK_TYPES = [
  "numeric_eval",
  "expression_equivalent",
  "equation_solution",
  "choice_matches_answer",
  "statement_truth",
  "cross_check",
] as const;
const STATUSES = [
  "terverifikasi",
  "dicek_silang",
  "belum_dapat_diverifikasi",
  "ketidaksesuaian",
] as const;
const DIFFICULTIES = ["mudah", "sedang", "sulit"] as const;
// questions.status -> what the teacher sees. Reject writes "archived" (spec decision 1).
const DECISIONS: Record<string, ReviewQuestion["decision"]> = {
  draft: "draft",
  approved: "approved",
  archived: "rejected",
};

function projectChecks(trace: QuestionTrace): ReviewCheck[] {
  return trace.verification.checks.map((check) => ({
    type: (CHECK_TYPES as readonly string[]).includes(check.type)
      ? (check.type as ReviewCheck["type"])
      : "other",
    status:
      check.status === "pass" || check.status === "fail" ? check.status : "unsupported",
    detail: check.detail,
  }));
}

// The page of a citation: the cited page's number, else the one in its anchor ("hal. 5"), which
// outlives the material.
function sourcePage(source: QuestionTrace["materialSources"][number]): number | null {
  if (source.pageNo !== null) return source.pageNo;
  const match = /(\d+)/.exec(source.anchorLabel);
  return match ? Number(match[1]) : null;
}

export function projectSources(trace: QuestionTrace): ReviewQuestion["sources"] {
  return trace.materialSources.map((source) => {
    const page = sourcePage(source);
    return {
      title: source.title,
      page,
      href:
        source.live && source.materialId !== null && page !== null
          ? `/materials/${source.materialId}?page=${String(page)}`
          : null,
    };
  });
}

export type VersionContent = Awaited<ReturnType<typeof loadVersionContent>>[number];

/**
 * Content of the given versions, owner-filtered; joined to the question for its decision state.
 */
export async function loadVersionContent(
  db: AnyDb,
  ownerId: string,
  versionIds: string[],
) {
  if (versionIds.length === 0) return [];
  return db
    .select({
      id: questionVersions.id,
      questionId: questionVersions.questionId,
      type: questions.type,
      origin: questions.origin,
      stemMd: questionVersions.stemMd,
      options: questionVersions.options,
      answer: questionVersions.answer,
      answerRules: questionVersions.answerRules,
      explanationMd: questionVersions.explanationMd,
      steps: questionVersions.steps,
      parts: questionVersions.parts,
      figure: questionVersions.figure,
      sceneWords: questionVersions.sceneWords,
      illustration: questionVersions.illustration,
      stimulusId: stimuli.id,
      stimulusBodyMd: stimuli.bodyMd,
      stimulusFigure: stimuli.figure,
      difficulty: questions.difficulty,
      cognitiveLevel: questions.cognitiveLevel,
      status: questions.status,
      rowVersion: questions.rowVersion,
      approvalOverride: questions.approvalOverride,
      bankedAt: questions.bankedAt,
      approvedVersionId: questions.approvedVersionId,
      currentVersionId: questions.currentVersionId,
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
        eq(questionVersions.ownerId, ownerId),
        inArray(questionVersions.id, versionIds),
      ),
    );
}

export function toReviewStatus(status: string): ReviewQuestion["verification"]["status"] {
  return (STATUSES as readonly string[]).includes(status)
    ? (status as ReviewQuestion["verification"]["status"])
    : "belum_dapat_diverifikasi";
}

export function projectCurriculum(
  trace: QuestionTrace | undefined,
): RequestReview["curriculum"] {
  const first = trace?.curriculum ?? null;
  return (
    first && {
      versionCode: first.versionCode,
      versionTitle: first.versionTitle,
      elementCode: first.element.code,
      elementName: first.element.name,
      topicTitle: first.topicTitle,
      objectives: first.objectives,
      // The seed's internal notes never reach the teacher (S-16).
      sourceAnchor: teacherSourceAnchor(first.sourceAnchor) ?? null,
    }
  );
}

type ProjectedBody = ReviewTypeContent &
  Pick<ReviewCommon, "answerDisplayMd" | "explanationMd" | "steps">;

// The type-specific part of what the teacher sees (never the machine answer); null when the
// stored content is not complete enough to review.
function projectBody(body: QuestionBody): ProjectedBody | null {
  return matchType<QuestionBody, ProjectedBody | null>(body, {
    multiple_choice: (mc) =>
      isReviewableMcBody(mc)
        ? {
            type: mc.type,
            options: mc.options,
            correctLabel: mc.correctLabel,
            answerDisplayMd: mc.answerDisplayMd,
            explanationMd: mc.explanationMd,
            steps: mc.steps,
          }
        : null,
    two_tier: (tiers) =>
      isReviewableTwoTierBody(tiers)
        ? {
            type: tiers.type,
            options: tiers.options,
            correctLabel: tiers.correctLabel,
            reason: tiers.reason,
            answerDisplayMd: tiers.answerDisplayMd,
            explanationMd: tiers.explanationMd,
            steps: tiers.steps,
          }
        : null,
    essay: (essay) =>
      isReviewableEssayBody(essay)
        ? {
            type: essay.type,
            keyPoints: essay.keyPoints,
            unit: essay.unit,
            answerDisplayMd: essay.answerDisplayMd,
            explanationMd: essay.explanationMd,
            steps: essay.steps,
          }
        : null,
    matching: (matching) =>
      isReviewableMatchingBody(matching)
        ? {
            type: matching.type,
            premises: matching.premises,
            responses: matching.responses,
            answerDisplayMd: matching.answerDisplayMd,
            explanationMd: matching.explanationMd,
            steps: matching.steps,
          }
        : null,
    short_answer: (short) =>
      isReviewableShortAnswerBody(short)
        ? {
            type: short.type,
            hitungan: short.hitungan,
            unit: short.unit,
            accepted: short.accepted,
            answerDisplayMd: short.answerDisplayMd,
            explanationMd: short.explanationMd,
            steps: short.steps,
          }
        : null,
    complex_choice: (complex) =>
      isReviewableComplexChoiceBody(complex)
        ? {
            type: complex.type,
            variant: complex.variant,
            statements: complex.statements,
            answerDisplayMd: complex.answerDisplayMd,
            explanationMd: complex.explanationMd,
            steps: complex.steps,
          }
        : null,
  });
}

/**
 * The one place a stored version becomes what the teacher may see. Nothing about models, providers,
 * tokens, prompts or the machine answer leaves this function. Returns null for malformed stored
 * content (skip, never throw).
 */
export function projectReviewQuestion(
  trace: QuestionTrace,
  row: VersionContent | undefined,
): ReviewQuestion | null {
  const body = row ? readStoredBody(row.type, row) : null;
  const content = body ? projectBody(body) : null;
  if (!row || !content) return null;
  const answerRules =
    content.type === "short_answer" || content.type === "essay"
      ? parseAnswerRules(row.answerRules)
      : null;
  const status = toReviewStatus(trace.verification.status);
  const verdict = trace.verification.crossCheck?.verdict;
  // An approval counts only for the version that was approved: a regeneration moves the current
  // version without touching the status, so an older approval reads as a draft again.
  // Rejection (archived) is about the question and stays rejected.
  const approvalCurrent =
    row.status === "approved" &&
    row.approvedVersionId !== null &&
    row.approvedVersionId === row.currentVersionId;
  const decision: ReviewQuestion["decision"] =
    row.status === "approved"
      ? approvalCurrent
        ? "approved"
        : "draft"
      : (DECISIONS[row.status] ?? "draft");
  return {
    questionId: trace.questionId,
    versionId: trace.versionId,
    versionNo: trace.versionNo,
    rowVersion: row.rowVersion,
    ...(row.origin === "manual" ? { own: true as const } : {}),
    decision,
    override: decision === "approved" && row.approvalOverride != null,
    banked: approvalCurrent && row.bankedAt != null,
    difficulty: (DIFFICULTIES as readonly string[]).includes(row.difficulty)
      ? (row.difficulty as ReviewQuestion["difficulty"])
      : "sedang",
    level: COGNITIVE_LEVELS.find((level) => level === row.cognitiveLevel) ?? null,
    stemMd: row.stemMd,
    ...figureProp(row.figure),
    ...pictureView(row.id, row.illustration),
    ...(trace.pictureRemoved ? { pictureRemoved: true as const } : {}),
    ...(row.stimulusId === null
      ? {}
      : {
          stimulus: {
            id: row.stimulusId,
            bodyMd: row.stimulusBodyMd ?? "",
            figure: readFigure(row.stimulusFigure),
          },
        }),
    ...content,
    ...(answerRules ? { answerRules } : {}),
    sources: projectSources(trace),
    verification: {
      status,
      checked: trace.verification.verifierVersion !== null,
      checks: projectChecks(trace),
      crossCheck:
        verdict === "agree" || verdict === "disagree" || verdict === "unknown"
          ? verdict
          : null,
      // A picture change is a version of its own, not a rewrite of the question.
      regenerated:
        trace.versionNo -
          trace.versions.filter(
            (v) => v.changeKind === "illustrated" && v.versionNo <= trace.versionNo,
          ).length >=
        2,
      regenerationFailed: trace.verification.regenerationFailed,
    },
  };
}

/**
 * Says, on each question, what the teacher may do about its picture. Nothing when pictures are
 * off. Under RLS or on the service connection: every read names the owner.
 */
export async function addPictureOptions(
  db: AnyDb,
  input: {
    ownerId: string;
    questions: ReviewQuestion[];
    content: VersionContent[];
    pictures?: () => boolean;
    picturesLeft?: number;
  },
): Promise<void> {
  if (!(input.pictures ?? picturesAvailable)()) return;
  const { ownerId, questions: list } = input;
  const drawing = await questionsAwaitingPicture(db, ownerId);
  const fromCurriculum = await questionsFromCurriculum(
    db,
    ownerId,
    list.map((question) => question.questionId),
  );
  // Pictures still being drawn are already spoken for.
  const atLimit =
    input.picturesLeft !== undefined && input.picturesLeft - drawing.size <= 0;
  for (const question of list) {
    const row = input.content.find((candidate) => candidate.id === question.versionId);
    question.pictureOptions = {
      canDraw:
        fromCurriculum.has(question.questionId) &&
        row !== undefined &&
        sceneWordsFor(row).length > 0,
      pendingJobId: drawing.get(question.questionId) ?? null,
      ...(atLimit ? { atLimit: true as const } : {}),
    };
  }
}

/**
 * What the review page may show: the current version's content plus a whitelisted slice of its
 * trace. Nothing about models, providers, tokens, prompts or the machine answer leaves this function.
 */
export async function getRequestReview(
  db: AnyDb,
  input: {
    ownerId: string;
    requestId: string;
    /** Whether pictures are offered; the configured feature by default. */
    pictures?: () => boolean;
    /** How many the teacher may still ask for today (read on the service connection). */
    picturesLeft?: number;
  },
): Promise<RequestReview | null> {
  const request = (
    await db
      .select({ params: generationRequests.params })
      .from(generationRequests)
      .where(
        and(
          eq(generationRequests.id, input.requestId),
          eq(generationRequests.ownerId, input.ownerId),
        ),
      )
      .limit(1)
  ).at(0);
  if (!request) return null;

  const traces = await getRequestTraces(db, input);
  const content = await loadVersionContent(
    db,
    input.ownerId,
    traces.map((trace) => trace.versionId),
  );

  const reviewQuestions: ReviewQuestion[] = [];
  for (const trace of traces) {
    const projected = projectReviewQuestion(
      trace,
      content.find((candidate) => candidate.id === trace.versionId),
    );
    if (projected) reviewQuestions.push(projected);
  }

  await addPictureOptions(db, {
    ownerId: input.ownerId,
    questions: reviewQuestions,
    content,
    pictures: input.pictures,
    picturesLeft: input.picturesLeft,
  });

  // Read after the pending jobs: a job notes its skip before it finishes.
  const [noted] = await db
    .select({ pictureSkips: generationRequests.pictureSkips })
    .from(generationRequests)
    .where(
      and(
        eq(generationRequests.id, input.requestId),
        eq(generationRequests.ownerId, input.ownerId),
      ),
    );
  const pictureSkips = readPictureSkips(noted.pictureSkips);

  const requestParams = generationParamsSchema.safeParse(request.params);
  return {
    requested: requestParams.success
      ? requestParams.data.quantity
      : reviewQuestions.length,
    curriculum: projectCurriculum(traces[0]),
    questions: reviewQuestions,
    ...(pictureSkips ? { pictureSkips } : {}),
  };
}
