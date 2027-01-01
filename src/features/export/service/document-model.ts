// The document model (decision 8): everything the three documents print, resolved once from the
// pinned snapshot and the school template, so the HTML renderer (and the DOCX renderer of Task 7)
// only lay it out. Documents are Indonesian whatever the UI language is.
//
// Numbering: items come in `numberedOrder(sections, seed)` (Task 5), which is the shuffled order
// when shuffle is on. The paper, the key and the solutions all read this one list, so the key's
// No / Jawaban / Skor rows can never drift from the numbers printed on the paper.
import {
  snapshotOrder,
  snapshotPoints,
  type ApprovalSnapshot,
} from "@/features/assessments";
import { figureAlt } from "@/features/figures/alt";
import { stimulusKind } from "@/features/question-types/stimulus";
import { liftMarkdownTable } from "@/features/question-types/stimulus-table";
import { stimulusHeading, type ExportStimulus } from "./layouts/stimulus";
import { layoutFigure, type FigureLayout } from "@/features/figures/layout";
import type { FigureSpec } from "@/features/figures/spec";
import {
  DEFAULT_PAPER_SIZE,
  sanitizeSvg,
  type PaperSize,
  type StudentField,
  type TemplateFont,
  type TemplateView,
} from "@/features/templates";
import type { StoredPicture } from "@/lib/illustration";
import { matchType } from "@/lib/match-type";
import type { OptionLabel } from "@/lib/question-types";
import {
  complexChoiceBodyMarkdown,
  complexChoiceLayout,
  complexChoiceShare,
  complexChoiceSolution,
  type ComplexChoiceExportVersion,
  type ComplexChoiceLayout,
} from "./layouts/complex-choice";
import {
  DEFAULT_ANSWER_LINES,
  ESSAY_KEY_NOTE,
  essayLayout,
  keyPointLines,
  type EssayExportVersion,
  type EssayLayout,
} from "./layouts/essay";
import {
  matchingBodyMarkdown,
  matchingLayout,
  matchingShare,
  matchingSolution,
  type MatchingExportVersion,
  type MatchingLayout,
} from "./layouts/matching";
import {
  reasonLines,
  twoTierBodyMarkdown,
  twoTierLayout,
  twoTierShare,
  type TwoTierExportVersion,
  type TwoTierLayout,
} from "./layouts/two-tier";
import {
  mcBodyMarkdown,
  mcCorrectOption,
  mcLayout,
  type McExportVersion,
  type McLayout,
} from "./layouts/mc";
import {
  shortAnswerBodyMarkdown,
  shortAnswerLayout,
  type ShortAnswerExportVersion,
  type ShortAnswerLayout,
} from "./layouts/short-answer";

export type { OptionLabel };

/** The content of one pinned question version, one member per built type, with its figure. */
export type ExportVersion = (
  | McExportVersion
  | ShortAnswerExportVersion
  | ComplexChoiceExportVersion
  | EssayExportVersion
  | MatchingExportVersion
  | TwoTierExportVersion
) & { figure?: FigureSpec; stimulus?: VersionStimulus; picture?: StoredPicture };

/** The stimulus of the pinned version of a question of a set. */
export interface VersionStimulus {
  id: string;
  bodyMd: string;
  figure?: FigureSpec | null;
}

/** A figure ready to print: a drawing or a table, and the words that stand for it. */
export type ExportFigure = FigureLayout & { alt: string };

/** A decorative picture ready to print (D-053). */
export interface ExportPicture {
  dataUri: string;
  bytes: Uint8Array;
  contentType: StoredPicture["contentType"];
  width: number;
  height: number;
  alt: string;
}

/** The approval snapshot (structure, order, seed, scoring) plus the content of each pinned version. */
export interface ExportSnapshot extends ApprovalSnapshot {
  versions: ReadonlyMap<string, ExportVersion>;
}

/** What differs between question types in a printed item. */
export type ExportLayout =
  | McLayout
  | ShortAnswerLayout
  | ComplexChoiceLayout
  | EssayLayout
  | MatchingLayout
  | TwoTierLayout;

export type ExportItem = ExportLayout & {
  itemId: string;
  /** The number printed on the paper (1..n across sections, shuffled when shuffle is on). */
  number: number;
  stemMd: string;
  /** The points after the scoring mode. */
  points: number;
  steps: string[];
  /** Printed under the stem on the paper and the solutions. */
  figure?: ExportFigure;
  /** Decoration only; printed under the stem, at reduced width. */
  picture?: ExportPicture;
  /** The question has a picture that could not be read: the documents go without it. */
  pictureMissing?: true;
  /** On the first question of a set: what the set shares, printed above it. */
  stimulus?: ExportStimulus;
};

const exportFigure = (spec: FigureSpec): ExportFigure => ({
  ...layoutFigure(spec),
  alt: figureAlt(spec),
});

function exportPicture(
  stored: StoredPicture | undefined,
  pictures: ReadonlyMap<string, Uint8Array> | undefined,
  versionId: string,
): { picture?: ExportPicture; pictureMissing?: true } {
  if (!stored || !pictures) return {};
  const bytes = pictures.get(versionId);
  if (!bytes) return { pictureMissing: true };
  const { contentType, width, height, alt } = stored;
  const dataUri = `data:${contentType};base64,${Buffer.from(bytes).toString("base64")}`;
  return { picture: { dataUri, bytes, contentType, width, height, alt } };
}

function toLayout(version: ExportVersion, answerLines: number): ExportLayout {
  return matchType<ExportVersion, ExportLayout>(version, {
    multiple_choice: mcLayout,
    short_answer: shortAnswerLayout,
    complex_choice: complexChoiceLayout,
    essay: (essay) => essayLayout(essay, answerLines),
    matching: matchingLayout,
    two_tier: twoTierLayout,
  });
}

/** What the solutions print after "Jawaban: ". */
export interface SolutionAnswer {
  /** Plain text first: the letter of the correct option, or nothing. */
  lead: string;
  /** Between the letter and its text. */
  separator: string;
  /** The answer as Markdown: the option's text, or the value itself. */
  markdown?: string;
  /** The letter, when `markdown` is an option's text (a failed formula is named by it). */
  label?: OptionLabel;
}

export const solutionAnswer = (item: ExportItem): SolutionAnswer =>
  matchType<ExportItem, SolutionAnswer>(item, {
    multiple_choice: (mc) => {
      const correct = mcCorrectOption(mc);
      return {
        lead: mc.answerMd,
        separator: ". ",
        ...(correct ? { markdown: correct.textMd, label: correct.label } : {}),
      };
    },
    short_answer: (short) => ({ lead: "", separator: "", markdown: short.answerMd }),
    complex_choice: (complex) => ({
      lead: "",
      separator: "",
      markdown: complexChoiceSolution(complex),
    }),
    essay: (essay) => ({ lead: "", separator: "", markdown: essay.answerMd }),
    matching: (matching) => ({
      lead: "",
      separator: "",
      markdown: matchingSolution(matching),
    }),
    // The answer tier, like a pilihan ganda; the reason is a line of its own below.
    two_tier: (tiers) => {
      const correct = mcCorrectOption(tiers.answerTier);
      return {
        lead: tiers.answerTier.answerMd,
        separator: ". ",
        ...(correct ? { markdown: correct.textMd, label: correct.label } : {}),
      };
    },
  });

/** The Markdown an item prints under its stem. */
export const bodyMarkdown = (item: ExportItem): string[] =>
  matchType<ExportItem, string[]>(item, {
    multiple_choice: mcBodyMarkdown,
    short_answer: shortAnswerBodyMarkdown,
    complex_choice: complexChoiceBodyMarkdown,
    // Ruled lines only.
    essay: () => [],
    matching: matchingBodyMarkdown,
    two_tier: twoTierBodyMarkdown,
  });

/** The lines under an uraian's model answer on the key: its rule, then the key points. */
export const essayKeyLines = (key: EssayKey): string[] => [
  ...(key.rule ? [key.rule] : []),
  ...keyPointLines(key),
];

/** What the paper adds under a question's stem: the rounding it asks for. */
export const roundingLine = (item: ExportItem): string | undefined =>
  item.type === "short_answer" || item.type === "essay" ? item.roundingLine : undefined;

/** The Markdown lines the solutions print under the answer: key points, or the reason. */
export function solutionExtras(item: ExportItem): string[] {
  if (item.type === "essay") return keyPointLines(item);
  return item.type === "two_tier" ? reasonLines(item) : [];
}

export interface ExportDocument {
  meta: {
    title: string;
    kindLabel: string;
    grade: number;
    /** "Selasa, 17 November 2026" */
    examDate: string | null;
    durationMinutes: number | null;
    instructionsMd: string | null;
    subject: string;
  };
  header: {
    schoolName: string;
    /** Printed ABOVE the school name, as in the letterhead preview of the Settings card. */
    lines: string[];
    /** The logo as an image data URI (never inline markup, Ruling R13), or null. */
    logoDataUri: string | null;
  };
  studentFields: { key: StudentField; label: string }[];
  sections: { title: string; instructionsMd: string | null; items: ExportItem[] }[];
  page: { paper: PaperSize; font: TemplateFont };
}

const KIND_LABELS: Record<string, string> = {
  latihan: "Latihan Soal",
  ulangan_harian: "Ulangan Harian",
  sts: "Sumatif Tengah Semester",
  sas: "Sumatif Akhir Semester",
  custom: "Asesmen",
};

const STUDENT_FIELD_LABELS: Record<StudentField, string> = {
  name: "Nama",
  class: "Kelas",
  number: "No. absen",
  date: "Tanggal",
};

const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** "2026-11-17" -> "Selasa, 17 November 2026" (anything else is printed as given). */
export function formatExamDate(value: string | null): string | null {
  if (value === null) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1) return value;
  return `${DAYS[date.getUTCDay()]}, ${String(day)} ${MONTHS[month - 1]} ${String(year)}`;
}

const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/svg+xml"]);

/**
 * The logo as a base64 image data URI, for an <img> only (Ruling R13). A raster is encoded as it
 * is; an SVG is sanitised again (the stored bytes were sanitised at upload, this is defence in
 * depth) and a failure drops the logo. Base64 keeps the SVG namespace URL out of the HTML text.
 */
function logoDataUri(
  logo: { bytes: Uint8Array; contentType: string } | null | undefined,
): string | null {
  if (!logo || !LOGO_TYPES.has(logo.contentType)) return null;
  let bytes = logo.bytes;
  if (logo.contentType === "image/svg+xml") {
    let source: string;
    try {
      source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      return null;
    }
    const clean = sanitizeSvg(source);
    if (!clean.ok) return null;
    bytes = new TextEncoder().encode(clean.data);
  }
  return `data:${logo.contentType};base64,${Buffer.from(bytes).toString("base64")}`;
}

export function buildDocumentModel(
  snapshot: ExportSnapshot,
  template: TemplateView | null,
  options?: {
    logo?: { bytes: Uint8Array; contentType: string } | null;
    /** By version id (load-pictures.ts). Left out, no picture is printed or marked. */
    pictures?: ReadonlyMap<string, Uint8Array>;
  },
): ExportDocument {
  const items = new Map(
    snapshot.sections
      .flatMap((section) => section.items)
      .map((item) => [item.itemId, item]),
  );
  const points = snapshotPoints(snapshot);
  const numbered = new Map(snapshotOrder(snapshot).map((s) => [s.sectionId, s.items]));

  const stimulusOf = (itemId: string) => {
    const item = items.get(itemId);
    return item ? snapshot.versions.get(item.versionId)?.stimulus : undefined;
  };
  // What the set starting at `index` shares; nothing when the item before already printed it.
  const setStimulus = (
    order: readonly { itemId: string; number: number }[],
    index: number,
  ): ExportStimulus | undefined => {
    const stored = stimulusOf(order[index].itemId);
    // A set saved before tables were converted keeps its Markdown table in the text: printed as one.
    const stimulus = stored && liftMarkdownTable(stored);
    const sameAt = (at: number) =>
      at >= 0 && at < order.length && stimulusOf(order[at].itemId)?.id === stimulus?.id;
    if (!stimulus || sameAt(index - 1)) return undefined;
    let last = index;
    while (sameAt(last + 1)) last += 1;
    const { figure } = stimulus;
    return {
      heading: stimulusHeading(
        stimulusKind(figure),
        order[index].number,
        order[last].number,
      ),
      questions: last - index + 1,
      bodyMd: stimulus.bodyMd,
      ...(figure ? { figure: exportFigure(figure) } : {}),
    };
  };

  const sections = snapshot.sections.map((section) => ({
    title: section.title,
    instructionsMd: section.instructionsMd,
    items: (numbered.get(section.id) ?? []).map(
      ({ itemId, number }, index, order): ExportItem => {
        const item = items.get(itemId);
        const content = item ? snapshot.versions.get(item.versionId) : undefined;
        if (!item || !content) {
          throw new Error("export: the content of a pinned question version is missing");
        }
        const stimulus = setStimulus(order, index);
        return {
          ...exportPicture(content.picture, options?.pictures, item.versionId),
          ...toLayout(content, template?.answerLines ?? DEFAULT_ANSWER_LINES),
          itemId,
          number,
          stemMd: content.stemMd,
          // Not computable (normalised with no points): the stored points stand in.
          points: points?.get(itemId) ?? item.storedPoints,
          steps: content.steps,
          ...(content.figure ? { figure: exportFigure(content.figure) } : {}),
          ...(stimulus ? { stimulus } : {}),
        };
      },
    ),
  }));

  return {
    meta: {
      title: snapshot.title,
      kindLabel: KIND_LABELS[snapshot.kind] ?? KIND_LABELS.custom,
      grade: snapshot.grade,
      examDate: formatExamDate(snapshot.examDate),
      durationMinutes: snapshot.durationMinutes,
      instructionsMd: snapshot.instructionsMd ?? template?.defaultInstructions ?? null,
      subject: template?.subject ?? "Matematika",
    },
    header: {
      schoolName: template?.schoolName ?? "",
      lines: [...(template?.headerLines ?? [])],
      logoDataUri: logoDataUri(options?.logo),
    },
    studentFields: (template?.studentFields ?? ["name", "class"]).map((key) => ({
      key,
      label: STUDENT_FIELD_LABELS[key],
    })),
    sections,
    page: {
      paper: template?.paperSize ?? DEFAULT_PAPER_SIZE,
      font: template?.font ?? "times",
    },
  };
}

export interface KeyRow {
  number: number;
  answer: string;
  points: number;
  /** The answer is Markdown with math (a value), not a plain option letter. */
  rich: boolean;
  /** Under the answer: what each part is worth, on a type with partial credit. */
  note?: string;
  /** Under the answer of an isian singkat: how it is judged. */
  rule?: string;
}

/** The answer key rows, in paper order: the same numbers the paper prints. */
export function keyRows(doc: ExportDocument): KeyRow[] {
  return doc.sections
    .flatMap((section) => section.items)
    .map((item) => ({
      number: item.number,
      // A model answer is too wide for its column: it is printed under the table.
      answer: item.type === "essay" ? ESSAY_KEY_NOTE : item.answerMd,
      points: item.points,
      rich: item.type === "short_answer",
      ...(item.type === "complex_choice"
        ? { note: complexChoiceShare(item, item.points) }
        : {}),
      ...(item.type === "matching" ? { note: matchingShare(item, item.points) } : {}),
      ...(item.type === "two_tier" ? { note: twoTierShare(item.points) } : {}),
      ...(item.type === "short_answer" && item.ruleLine ? { rule: item.ruleLine } : {}),
    }))
    .sort((a, b) => a.number - b.number);
}

export interface EssayKey {
  number: number;
  answerMd: string;
  keyPoints: string[];
  /** Under the model answer: how it is judged. */
  rule?: string;
}

/** The model answers and key points printed under the key table, in paper order. */
export function essayKeys(doc: ExportDocument): EssayKey[] {
  return doc.sections
    .flatMap((section) => section.items)
    .flatMap((item) =>
      item.type === "essay"
        ? [
            {
              number: item.number,
              answerMd: item.answerMd,
              keyPoints: item.keyPoints,
              ...(item.ruleLine ? { rule: item.ruleLine } : {}),
            },
          ]
        : [],
    )
    .sort((a, b) => a.number - b.number);
}
