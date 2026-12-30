// The optional figure of a generated question, on every type. A figure the model got wrong fails
// that one question in the structural checks, never the whole batch at parsing.
import { z } from "zod";
import { checkFigure } from "@/features/figures/checks";
import { normalizeFigure } from "@/features/figures/normalize";
import { figureSchema, parseFigure, type FigureSpec } from "@/features/figures/spec";
import type { StructuralFinding } from "./mc-checks";
import { hasMarkdownTable } from "./stimulus-table";

// `paths` are the schema fields that could not be read, for the usage events: never a value.
export type AiFigure = { spec: FigureSpec } | { error: string; paths: string[] };

const KINDS: readonly string[] = [
  "triangle",
  "quadrilateral",
  "circle",
  "angle",
  "solid",
  "coordinate",
  "number_line",
  "table",
  "bar_chart",
  "pie_chart",
  "line_chart",
] satisfies FigureSpec["kind"][];

// Enough to say what went wrong without letting a long list fill the event.
const MAX_PATHS = 10;

function unreadablePaths(input: unknown): string[] {
  const issues = figureSchema.safeParse(input).error?.issues ?? [];
  const given = (input as { kind?: unknown } | null)?.kind;
  const kind = typeof given === "string" && KINDS.includes(given) ? given : "unknown";
  const paths = issues.map((issue) => [kind, ...issue.path.map(String)].join("."));
  return [...new Set(paths)].slice(0, MAX_PATHS);
}

// A question is checked and then passed on: an unreadable figure keeps what was found the first
// time. Held by identity, so an answer cannot pose as one.
const unread = new WeakSet<object>();

export const figureField = z
  .unknown()
  .transform((value): AiFigure | undefined => {
    if (value === undefined || value === null) return undefined;
    if (typeof value === "object" && unread.has(value)) return value as AiFigure;
    // Already read once (a question checked and then passed on).
    const input = normalizeFigure(isRead(value) ? value.spec : value);
    const parsed = parseFigure(input);
    if (parsed.ok) return { spec: parsed.spec };
    const failed = { error: parsed.error, paths: unreadablePaths(input) };
    unread.add(failed);
    return failed;
  })
  .optional();

const isRead = (value: unknown): value is { spec: unknown } =>
  typeof value === "object" && value !== null && "spec" in value;

/** The stored figure of a generated question: the spec, or null. */
export function figureOf(question: { figure?: AiFigure }): FigureSpec | null {
  return question.figure && "spec" in question.figure ? question.figure.spec : null;
}

// Where the numbers of a figure may come from: the stem, the answer and the claims (with the
// statements and pairs they are about). Not the wrong options.
const SOURCES = [
  "stem_md",
  "answer",
  "verification_claims",
  "statements",
  "premises",
  "responses",
] as const;

function textsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value === "number") return [String(value)];
  if (typeof value !== "object" || value === null) return [];
  return Object.values(value).flatMap(textsIn);
}

const sourceTexts = (question: object): string[] => {
  const fields = question as unknown as Record<string, unknown>;
  return SOURCES.flatMap((key) => textsIn(fields[key]));
};

function findingsOf(
  figure: AiFigure | undefined,
  source: () => string[],
): StructuralFinding[] {
  if (!figure) return [];
  if ("error" in figure) {
    return [{ code: "figure_invalid", message: "Data gambar tidak dapat dipakai." }];
  }
  const problems = checkFigure(figure.spec, source());
  return problems.length === 0
    ? []
    : [{ code: "figure_inconsistent", message: problems.join(" ") }];
}

// Words that send the reader to a drawing. Generous on purpose: a question kept without the figure
// it talks about cannot be answered, one refused is only written again.
const FIGURE_WORDS =
  /gambar|diagram|grafik|tabel|sketsa|denah|ilustrasi|bidang (?:koordinat|kartesius)|garis bilangan|\b(?:tampak|terlihat|ditunjukkan|disajikan|di samping)\b|\bperhatikan\b(?!\s+(?:pernyataan|persamaan))/i;
const SHAPES =
  "segitiga|persegi|jajar ?genjang|belah ketupat|trapesium|layang|lingkaran|juring|sudut|kubus|balok|prisma|limas|tabung|kerucut|bola|bangun|bidang|garis|data|peta|pola";
const HERE = "berikut|di bawah ini|di atas";
const SHAPE_HERE = new RegExp(
  `(?:${SHAPES})[^.?!]{0,40}(?:${HERE})|(?:${HERE})[^.?!]{0,20}(?:${SHAPES})`,
  "i",
);

const SHAPE_REFERRED = new RegExp(
  `\\b(${SHAPES})(?:nya)?\\b[^.?!]{0,25}?\\btersebut\\b`,
  "gi",
);

// "segitiga tersebut" stands alone only when the stem has already spoken of that shape and gives
// numbers for it; otherwise it can only mean one that is drawn.
const pointsAtShape = (stem: string) =>
  [...stem.matchAll(SHAPE_REFERRED)].some(
    (match) =>
      !/\d/.test(stem) ||
      !new RegExp(`\\b${match[1]}`, "i").test(stem.slice(0, match.index)),
  );

/** Whether a stem cannot do without a figure. */
export const mentionsFigure = (stem: string) =>
  FIGURE_WORDS.test(stem) || SHAPE_HERE.test(stem) || pointsAtShape(stem);

// Far narrower than mentionsFigure: it refuses a question, so only words that mean a drawing is
// on the paper.
// "gambar di atas karton" is a photo or drawing laid on something, not one printed above.
const SENDS_TO_PICTURE =
  /\bperhatikan\s+gambar|\bgambar\s+(?:berikut|di\s+(?:bawah|samping|atas(?!\s+(?:(?:selembar|sebuah|sehelai)\s+)?(?:karton|kertas|kanvas|tripleks|papan))))/i;
// "Pada gambar denah 7 cm, skala 1:100" is a scale problem, which needs no picture.
const ON_THE_PICTURE = /\bpada\s+gambar\b/i;
const SCALE = /\b(?:ber)?skala(?:nya)?\b|\bperbandingan\s*\$?\s*1\s*:\s*\d/i;

/** A stem that sends the reader to a picture the question does not have. */
export function missingFigureFindings(question: {
  stem_md: string;
  figure?: AiFigure;
}): StructuralFinding[] {
  const { stem_md: stem, figure } = question;
  const sent =
    SENDS_TO_PICTURE.test(stem) || (ON_THE_PICTURE.test(stem) && !SCALE.test(stem));
  return !figure && sent && !hasMarkdownTable(stem)
    ? [{ code: "figure_missing", message: "Soal merujuk gambar yang tidak ada." }]
    : [];
}

export function figureFindings(question: { figure?: AiFigure }): StructuralFinding[] {
  return findingsOf(question.figure, () => sourceTexts(question));
}

/** A stimulus's figure may take its numbers from the stimulus or from any question of the set. */
export function stimulusFindings(
  stimulus: { body_md: string; figure?: AiFigure },
  questions: readonly object[],
): StructuralFinding[] {
  return findingsOf(stimulus.figure, () => [
    stimulus.body_md,
    ...questions.flatMap(sourceTexts),
  ]);
}
