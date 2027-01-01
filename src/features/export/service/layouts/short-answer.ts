// The layout model of an isian singkat item: an answer line on the paper (with space for the
// working on hitungan), and the answer itself on the key and the solutions.
import {
  keyRuleSentence,
  paperRoundingSentence,
  paperUnitNote,
  type AnswerRules,
} from "@/lib/answer-rules";

/** The content of one pinned isian singkat version. */
export interface ShortAnswerExportVersion {
  type: "short_answer";
  stemMd: string;
  hitungan: boolean;
  answerDisplayMd: string;
  unit: string | null;
  accepted: string[];
  steps: string[];
  explanationMd: string;
  /** Left out on a question without a rule. */
  answerRules?: AnswerRules;
}

export interface ShortAnswerLayout {
  type: "short_answer";
  /** The student writes the working above the answer line. */
  hitungan: boolean;
  /** The line to fill in, with the unit the answer is asked in. */
  answerLineMd: string;
  /** The answer and its other accepted forms, as the key prints them. */
  answerMd: string;
  /** Printed under the stem on the paper. */
  roundingLine?: string;
  /** Printed under the answer on the key. */
  ruleLine?: string;
}

/** An item of the document model with this layout. */
export type ShortAnswerItem = ShortAnswerLayout & { number: number };

/** Printed above the space left for the working. */
export const WORKING_LABEL = "Cara:";
/** Empty lines left for the working. */
export const WORKING_LINES = 4;
const DOTS = ".".repeat(48);

export function shortAnswerLayout(
  version: ShortAnswerExportVersion & { stimulus?: { bodyMd: string } },
): ShortAnswerLayout {
  const rules = version.answerRules ?? null;
  const unit = paperUnitNote(rules, version.unit) ?? version.unit;
  const rounding = paperRoundingSentence(rules, version.stemMd, version.stimulus?.bodyMd);
  const rule = keyRuleSentence(rules, version.unit);
  return {
    type: version.type,
    hitungan: version.hitungan,
    answerLineMd: `Jawaban: ${DOTS}${unit ? ` ${unit}` : ""}`,
    answerMd: [version.answerDisplayMd, ...version.accepted].join(" atau "),
    ...(rounding ? { roundingLine: rounding } : {}),
    ...(rule ? { ruleLine: rule } : {}),
  };
}

/** The Markdown the paper prints under the stem. */
export const shortAnswerBodyMarkdown = (item: ShortAnswerLayout): string[] => [
  item.answerLineMd,
];
