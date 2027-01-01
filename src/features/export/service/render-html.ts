// The HTML renderer (the in-app preview; the PDF is laid out from the same model by
// React-PDF, ADR-0021). One self-contained string: KaTeX rendered at build time with its stylesheet
// and fonts inlined, no URL of any kind, no script, a CSP meta that allows only inline styles and
// data: images and fonts. The text is Indonesian whatever the UI language is.
import "server-only";
import type { PaperSize, TemplateFont } from "@/features/templates";
import { FONT_STACKS, printCss } from "../assets/print-css";
import { matchType } from "@/lib/match-type";
import {
  solutionAnswer,
  solutionExtras,
  essayKeys,
  keyRows,
  roundingLine,
  type KeyRow,
  type ExportDocument,
  type ExportItem,
  type ExportFigure,
} from "./document-model";
import {
  CHOOSE_ALL,
  STATEMENT_HEADING,
  type ComplexChoiceItem,
} from "./layouts/complex-choice";
import { ESSAY_KEY_HEADING, keyPointLines, type EssayItem } from "./layouts/essay";
import type { McItem } from "./layouts/mc";
import {
  MATCH_HEADINGS,
  MATCH_INSTRUCTION,
  matchingRows,
  type MatchingItem,
} from "./layouts/matching";
import { REASON_LABEL, type TwoTierItem } from "./layouts/two-tier";
import { WORKING_LABEL, type ShortAnswerItem } from "./layouts/short-answer";
import { sceneSvg } from "./figure-svg";
import { katexInlineCss } from "./katex-assets";
import {
  escapeHtml as esc,
  renderRich,
  type RenderWarning,
  type RichContext,
} from "./rich-text";

export type { RenderWarning } from "./rich-text";
export type DocumentKind = "paper" | "key" | "solutions";
export interface RenderOptions {
  paper: PaperSize;
  font: TemplateFont;
}

const CSP =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:";
const FOOTER = "Halaman {page} dari {pages}";
/** The document's title line, also the PDF's and the browser tab's. */
export const DOCUMENT_TITLES: Record<DocumentKind, string> = {
  paper: "Naskah Soal",
  key: "Kunci Jawaban",
  solutions: "Pembahasan",
};

/** 20 -> "20", 2.5 -> "2,5", 0.125 -> "0,13" (Indonesian decimal comma, at most 2 places). */
export function formatPoints(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded).replace(".", ",");
}

function letterhead(doc: ExportDocument): string {
  const { logoDataUri, lines, schoolName } = doc.header;
  const text = [
    ...lines.map((line) => `<span class="line">${esc(line)}</span>`),
    schoolName ? `<span class="school">${esc(schoolName)}</span>` : "",
  ].join("");
  if (text === "" && !logoDataUri) return "";
  return `<header class="letterhead">${
    logoDataUri
      ? `<img class="logo" src="${logoDataUri}" alt="">`
      : '<div class="spacer"></div>'
  }<div class="text">${text}</div><div class="spacer"></div></header>`;
}

function titleBlock(doc: ExportDocument, kind: DocumentKind): string {
  const { meta } = doc;
  const rows: [string, string][] = [
    ["Mata pelajaran", meta.subject],
    ["Kelas", String(meta.grade)],
  ];
  if (meta.examDate) rows.push(["Hari, tanggal", meta.examDate]);
  if (meta.durationMinutes !== null) {
    rows.push(["Waktu", `${String(meta.durationMinutes)} menit`]);
  }
  return `<h1>${DOCUMENT_TITLES[kind]}</h1><p class="subtitle">${esc(meta.title)} (${esc(meta.kindLabel)})</p>
<table class="meta">${rows
    .map(([label, value]) => `<tr><th>${label}</th><td>: ${esc(value)}</td></tr>`)
    .join("")}</table>`;
}

function studentBlock(doc: ExportDocument): string {
  if (doc.studentFields.length === 0) return "";
  return `<div class="student">${doc.studentFields
    .map(
      ({ label }) =>
        `<div class="field"><span>${esc(label)}</span><span class="blank"></span></div>`,
    )
    .join("")}</div>`;
}

/** The pilihan ganda body: the options in 1, 2 or 4 columns. */
function mcBody(item: McItem, ctx: RichContext): string {
  const options = (item.options ?? [])
    .map((option) => {
      ctx.where = { part: "option", number: item.number, label: option.label };
      return `<div class="opt"><span class="lbl">${option.label}.</span><span class="txt">${renderRich(option.textMd, ctx, true)}</span></div>`;
    })
    .join("");
  return options
    ? `<div class="options cols-${String(item.columns)}">${options}</div>`
    : "";
}

/** The isian singkat body: space for the working on hitungan, then the line to fill in. */
function shortAnswerBody(item: ShortAnswerItem, ctx: RichContext): string {
  ctx.where = { part: "answer", number: item.number };
  const working = item.hitungan
    ? `<p class="working">${WORKING_LABEL}</p><div class="working-space"></div>`
    : "";
  return `<div class="short-answer">${working}<p class="answer-line">${renderRich(item.answerLineMd, ctx, true)}</p></div>`;
}

/** The PG kompleks body: lettered options to choose from, or a table of statements to tick. */
function complexChoiceBody(item: ComplexChoiceItem, ctx: RichContext): string {
  ctx.where = { part: "stem", number: item.number };
  const text = (md: string) => renderRich(md, ctx, true);
  if (item.tickColumns.length === 0) {
    const options = item.statements
      .map(
        (s) =>
          `<div class="opt"><span class="lbl">${s.label}.</span><span class="txt">${text(s.textMd)}</span></div>`,
      )
      .join("");
    return `<p class="choose-all">${CHOOSE_ALL}</p><div class="options cols-1">${options}</div>`;
  }
  const head = [STATEMENT_HEADING, ...item.tickColumns]
    .map((heading) => `<th>${heading}</th>`)
    .join("");
  const ticks = item.tickColumns.map(() => '<td class="tick"></td>').join("");
  const rows = item.statements
    .map((s) => `<tr><td>${s.label}. ${text(s.textMd)}</td>${ticks}</tr>`)
    .join("");
  return `<table class="statements"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** The menjodohkan body: premises with a blank to write in, beside the responses. */
function matchingBody(item: MatchingItem, ctx: RichContext): string {
  ctx.where = { part: "stem", number: item.number };
  const cell = (entry: { label: string; textMd: string } | undefined) =>
    entry ? `${entry.label}. ${renderRich(entry.textMd, ctx, true)}` : "";
  const head = MATCH_HEADINGS.map((heading) => `<th>${heading}</th>`).join("");
  const rows = matchingRows(item)
    .map(
      ({ premise, response }) =>
        `<tr><td>${cell(premise)}</td><td class="pick"></td><td>${cell(response)}</td></tr>`,
    )
    .join("");
  return `<p class="choose-all">${MATCH_INSTRUCTION}</p><table class="matching"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** The two-tier body: the options, then the reasons under their label. */
function twoTierBody(item: TwoTierItem, ctx: RichContext): string {
  const tier = (layout: TwoTierItem["answerTier"]) =>
    mcBody({ ...layout, number: item.number }, ctx);
  return `${tier(item.answerTier)}<p class="reason-label">${REASON_LABEL}</p>${tier(item.reasonTier)}`;
}

/** The uraian body: ruled lines to write on. */
function essayBody(item: EssayItem): string {
  return `<div class="answer-lines">${'<div class="rule"></div>'.repeat(item.lines)}</div>`;
}

/** Lines of Markdown under an answer, one paragraph each. */
function extraLines(lines: string[], number: number, ctx: RichContext): string {
  ctx.where = { part: "answer", number };
  return lines
    .map((line) => `<p class="extra">${renderRich(line, ctx, true)}</p>`)
    .join("");
}

/** The model answer and key points of each uraian, under the key table. */
function essayKeyBlock(doc: ExportDocument, ctx: RichContext): string {
  const keys = essayKeys(doc);
  if (keys.length === 0) return "";
  const items = keys
    .map((key) => {
      const n = String(key.number);
      ctx.where = { part: "answer", number: key.number };
      const answer = renderRich(key.answerMd, ctx, true);
      const rule = key.rule ? `<p class="extra">${esc(key.rule)}</p>` : "";
      return `<div class="item"><div class="num">${n}.</div><div class="body"><p class="extra">${answer}</p>${rule}${extraLines(keyPointLines(key), key.number, ctx)}</div></div>`;
    })
    .join("");
  return `<section><h2>${ESSAY_KEY_HEADING}</h2>${items}</section>`;
}

/** A figure: an inline drawing, or a table. */
function figureBlock(figure: ExportFigure | undefined, font: TemplateFont): string {
  if (!figure) return "";
  if (figure.type === "scene") {
    const svg = sceneSvg(figure.scene, {
      font: FONT_STACKS[font],
      alt: figure.alt,
      inline: true,
    });
    return `<div class="figure">${svg}</div>`;
  }
  const row = (cells: string[], tag: "th" | "td") =>
    `<tr>${cells.map((cell) => `<${tag}>${esc(cell)}</${tag}>`).join("")}</tr>`;
  const { headers, rows } = figure.table;
  return `<table class="figure-table" aria-label="${esc(figure.alt)}"><thead>${row(headers, "th")}</thead><tbody>${rows.map((cells) => row(cells, "td")).join("")}</tbody></table>`;
}

function pictureBlock(picture: ExportItem["picture"]): string {
  if (!picture) return "";
  return `<div class="picture"><img src="${picture.dataUri}" alt="${esc(picture.alt)}" width="${String(picture.width)}" height="${String(picture.height)}"></div>`;
}

/** What a set shares, above its first question. */
function stimulusBlock(item: ExportItem, ctx: RichContext, font: TemplateFont): string {
  const stimulus = item.stimulus;
  if (!stimulus) return "";
  ctx.where = { part: "stem", number: item.number };
  return `<div class="stimulus"><p class="stimulus-heading">${esc(stimulus.heading)}</p>${renderRich(stimulus.bodyMd, ctx)}${figureBlock(stimulus.figure, font)}</div>`;
}

function paperItem(item: ExportItem, ctx: RichContext, font: TemplateFont): string {
  ctx.where = { part: "stem", number: item.number };
  const stem = renderRich(item.stemMd, ctx);
  const body = matchType<ExportItem, string>(item, {
    multiple_choice: (mc) => mcBody(mc, ctx),
    short_answer: (short) => shortAnswerBody(short, ctx),
    complex_choice: (complex) => complexChoiceBody(complex, ctx),
    essay: essayBody,
    matching: (matching) => matchingBody(matching, ctx),
    two_tier: (tiers) => twoTierBody(tiers, ctx),
  });
  const rounding = roundingLine(item);
  const asked = rounding ? `<p class="extra">${esc(rounding)}</p>` : "";
  return `<div class="item" id="q-${String(item.number)}"><div class="num">${String(item.number)}.</div><div class="body"><div class="stem">${stem}</div>${pictureBlock(item.picture)}${figureBlock(item.figure, font)}${asked}${body}</div></div>`;
}

function solutionItem(item: ExportItem, ctx: RichContext, font: TemplateFont): string {
  const n = String(item.number);
  ctx.where = { part: "stem", number: item.number };
  const stem = renderRich(item.stemMd, ctx);
  const value = solutionAnswer(item);
  let answer = `Jawaban: ${esc(value.lead)}`;
  if (value.markdown !== undefined) {
    ctx.where =
      value.label === undefined
        ? { part: "answer", number: item.number }
        : { part: "option", number: item.number, label: value.label };
    answer += `${value.separator}${renderRich(value.markdown, ctx, true)}`;
  }
  const extras = extraLines(solutionExtras(item), item.number, ctx);
  const steps = item.steps
    .map((step, index) => {
      ctx.where = { part: "step", number: item.number, step: index + 1 };
      return `<li>${renderRich(step, ctx, true)}</li>`;
    })
    .join("");
  return `<div class="item" id="q-${n}"><div class="num">${n}.</div><div class="body"><div class="stem">${stem}</div>${pictureBlock(item.picture)}${figureBlock(item.figure, font)}<p class="answer">${answer}</p>${extras}${
    steps ? `<ol class="steps">${steps}</ol>` : ""
  }</div></div>`;
}

function keyAnswer(row: KeyRow, ctx: RichContext): string {
  if (row.note) return `${esc(row.answer)}<br><small>${esc(row.note)}</small>`;
  if (!row.rich) return esc(row.answer);
  ctx.where = { part: "answer", number: row.number };
  const answer = renderRich(row.answer, ctx, true);
  return row.rule ? `${answer}<br><small>${esc(row.rule)}</small>` : answer;
}

function keyTable(doc: ExportDocument, ctx: RichContext): string {
  const rows = keyRows(doc);
  const total = rows.reduce((sum, row) => sum + Math.round(row.points * 100), 0) / 100;
  return `<table class="key"><thead><tr><th>No</th><th>Jawaban</th><th>Skor</th></tr></thead><tbody>${rows
    .map(
      (row) =>
        `<tr class="key-row"><td>${String(row.number)}</td><td>${keyAnswer(row, ctx)}</td><td>${formatPoints(row.points)}</td></tr>`,
    )
    .join(
      "",
    )}</tbody><tfoot><tr><td colspan="2">Total</td><td>${formatPoints(total)}</td></tr></tfoot></table>`;
}

function body(
  doc: ExportDocument,
  kind: DocumentKind,
  ctx: RichContext,
  font: TemplateFont,
): string {
  const parts = [letterhead(doc), titleBlock(doc, kind)];
  if (kind === "key") {
    parts.push(keyTable(doc, ctx), essayKeyBlock(doc, ctx));
    return parts.join("");
  }
  if (kind === "paper") {
    parts.push(studentBlock(doc));
    if (doc.meta.instructionsMd) {
      ctx.where = { part: "instructions" };
      parts.push(
        `<div class="instructions"><strong>Petunjuk:</strong>${renderRich(doc.meta.instructionsMd, ctx)}</div>`,
      );
    }
  }
  for (const section of doc.sections) {
    parts.push(`<section><h2>${esc(section.title)}</h2>`);
    if (section.instructionsMd) {
      ctx.where = { part: "sectionInstructions", section: section.title };
      parts.push(
        `<div class="section-instructions">${renderRich(section.instructionsMd, ctx)}</div>`,
      );
    }
    parts.push(
      ...section.items.flatMap((item) => [
        stimulusBlock(item, ctx, font),
        kind === "paper" ? paperItem(item, ctx, font) : solutionItem(item, ctx, font),
      ]),
      "</section>",
    );
  }
  return parts.join("");
}

/** The document as one HTML string, with the math failures that fell back to plain text. */
export function renderDocument(
  doc: ExportDocument,
  kind: DocumentKind,
  options: RenderOptions,
): { html: string; warnings: RenderWarning[] } {
  const ctx: RichContext = {
    warnings: [],
    where: { part: "instructions" },
    usedMath: false,
  };
  const content = body(doc, kind, ctx, options.font);
  const html = `<!doctype html>
<html lang="id" data-paper="${options.paper}" data-footer="${FOOTER}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${DOCUMENT_TITLES[kind]} - ${doc.meta.title}`)}</title>
<style>${printCss(options.paper, options.font)}</style>${
    ctx.usedMath ? `\n<style>${katexInlineCss()}</style>` : ""
  }
</head>
<body><main class="sheet">${content}</main></body>
</html>
`;
  return { html, warnings: ctx.warnings };
}

export const renderHtml = (
  doc: ExportDocument,
  kind: DocumentKind,
  options: RenderOptions,
): string => renderDocument(doc, kind, options).html;
