// The layout model of an uraian item (D-010): ruled lines on the paper; the model answer and the
// key points on the key and the solutions.
import {
  keyRuleSentence,
  paperRoundingSentence,
  type AnswerRules,
} from "@/lib/answer-rules";

/** The content of one pinned uraian version. */
export interface EssayExportVersion {
  type: "essay";
  stemMd: string;
  answerDisplayMd: string;
  keyPoints: string[];
  steps: string[];
  explanationMd: string;
  unit?: string | null;
  /** Left out on a question without a rule. */
  answerRules?: AnswerRules;
}

export interface EssayLayout {
  type: "essay";
  /** The model answer. */
  answerMd: string;
  keyPoints: string[];
  /** Ruled lines under the stem (a template setting). */
  lines: number;
  /** Printed under the stem on the paper. */
  roundingLine?: string;
  /** Printed under the model answer on the key. */
  ruleLine?: string;
}

/** An item of the document model with this layout. */
export type EssayItem = EssayLayout & { number: number };

export const DEFAULT_ANSWER_LINES = 6;
/** What the key table says instead of a model answer too wide for its column. */
export const ESSAY_KEY_NOTE = "Lihat jawaban uraian di bawah";
/** The heading of the model answers under the key table. */
export const ESSAY_KEY_HEADING = "Jawaban uraian";
export const KEY_POINTS_HEADING = "Poin penilaian:";

export function essayLayout(
  version: EssayExportVersion & { stimulus?: { bodyMd: string } },
  lines: number,
): EssayLayout {
  const rules = version.answerRules ?? null;
  const rounding = paperRoundingSentence(rules, version.stemMd, version.stimulus?.bodyMd);
  const rule = keyRuleSentence(rules, version.unit);
  return {
    type: version.type,
    answerMd: version.answerDisplayMd,
    keyPoints: version.keyPoints,
    lines,
    ...(rounding ? { roundingLine: rounding } : {}),
    ...(rule ? { ruleLine: rule } : {}),
  };
}

/** The key points as printed, one line each under their heading. */
export const keyPointLines = (item: Pick<EssayLayout, "keyPoints">): string[] => [
  KEY_POINTS_HEADING,
  ...item.keyPoints.map((point) => `- ${point}`),
];
