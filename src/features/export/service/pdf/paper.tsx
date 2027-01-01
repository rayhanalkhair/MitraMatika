// The paper: title block, student fields, instructions box, sections and numbered questions with
// their options in 1, 2 or 4 columns (render-html.ts is the model).
import { Text, View } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { matchType } from "@/lib/match-type";
import { roundingLine, type ExportDocument, type ExportItem } from "../document-model";
import {
  CHOOSE_ALL,
  STATEMENT_HEADING,
  type ComplexChoiceItem,
} from "../layouts/complex-choice";
import type { EssayItem } from "../layouts/essay";
import {
  MATCH_HEADINGS,
  MATCH_INSTRUCTION,
  matchingRows,
  type MatchingItem,
} from "../layouts/matching";
import { REASON_LABEL, type TwoTierItem } from "../layouts/two-tier";
import type { McItem } from "../layouts/mc";
import {
  WORKING_LABEL,
  WORKING_LINES,
  type ShortAnswerItem,
} from "../layouts/short-answer";
import { DOCUMENT_TITLES, type DocumentKind } from "../render-html";
import { figureBlock, stemWithFigure, withPicture } from "./figure";
import { pdfFontFamily } from "./fonts";
import type { PdfContext, PdfLayout } from "./context";
import { plainText, richText } from "./rich";
import {
  BODY_PT,
  HEADING_MIN_PRESENCE,
  ITEM_GAP,
  LABEL_GAP,
  LABEL_WIDTH,
  NUMBER_COLUMN,
  NUMBER_GAP,
  NUMBER_WIDTH,
  OPTION_GAP,
  PARAGRAPH_GAP,
  WHOLE_ITEM_SHARE,
  LINE_HEIGHT,
  textStyle,
} from "./styles";

/** An item is laid out whole on one page when its estimate fits 90 % of a page (spike S4). */
export function keepsWhole(estimatePt: number, lay: PdfLayout): boolean {
  return estimatePt <= WHOLE_ITEM_SHARE * lay.contentHeight;
}

export function titleBlock(
  doc: ExportDocument,
  kind: DocumentKind,
  lay: PdfLayout,
): ReactElement {
  const { meta } = doc;
  const rows: [string, string][] = [
    ["Mata pelajaran", meta.subject],
    ["Kelas", String(meta.grade)],
  ];
  if (meta.examDate !== null && meta.examDate !== "") {
    rows.push(["Hari, tanggal", meta.examDate]);
  }
  if (meta.durationMinutes !== null) {
    rows.push(["Waktu", `${String(meta.durationMinutes)} menit`]);
  }
  return (
    <View key="title">
      {plainText(DOCUMENT_TITLES[kind].toUpperCase(), lay.font, {
        fontSize: 14,
        bold: true,
        style: { textAlign: "center", marginTop: 12, marginBottom: 2 },
      })}
      {plainText(`${meta.title} (${meta.kindLabel})`, lay.font, {
        style: { textAlign: "center", marginBottom: 8 },
      })}
      <View style={{ marginBottom: 8 }}>
        {rows.map(([label, value]) => (
          <View key={label} style={{ flexDirection: "row" }}>
            <Text style={textStyle(pdfFontFamily(lay.font), BODY_PT, { width: 96 })}>
              {label}
            </Text>
            {plainText(`: ${value}`, lay.font, { style: { flexShrink: 1 } })}
          </View>
        ))}
      </View>
    </View>
  );
}

/** "Nama", "Kelas" ... each followed by a dotted line to write on, two to a row. */
export function studentBlock(doc: ExportDocument, lay: PdfLayout): ReactElement | null {
  if (doc.studentFields.length === 0) return null;
  const half = (lay.contentWidth - 18) / 2;
  return (
    <View
      key="student"
      style={{ flexDirection: "row", flexWrap: "wrap", marginVertical: 8 }}
    >
      {doc.studentFields.map(({ key, label }, index) => (
        <View
          key={key}
          style={{
            width: half,
            flexDirection: "row",
            alignItems: "flex-end",
            marginBottom: 6,
            marginRight: index % 2 === 0 ? 18 : 0,
          }}
        >
          <Text style={textStyle(pdfFontFamily(lay.font))}>{label}</Text>
          <View
            style={{
              flexGrow: 1,
              marginLeft: 6,
              height: BODY_PT * LINE_HEIGHT,
              borderBottomWidth: 0.75,
              borderBottomStyle: "dotted",
              borderBottomColor: "#000000",
            }}
          />
        </View>
      ))}
    </View>
  );
}

/** The "Petunjuk:" box. */
export function instructionsBox(
  md: string,
  ctx: PdfContext,
  lay: PdfLayout,
): ReactElement {
  ctx.where = { part: "instructions" };
  const rich = richText(md, ctx, { font: lay.font, widthPt: lay.contentWidth - 18 });
  return (
    <View
      key="instructions"
      style={{
        borderWidth: 0.75,
        borderColor: "#000000",
        padding: 4,
        paddingHorizontal: 8,
        marginVertical: 8,
      }}
    >
      {plainText("Petunjuk:", lay.font, { bold: true })}
      {rich.nodes}
    </View>
  );
}

/** A section's heading (kept with the first lines after it) and its instructions. */
export function sectionHeading(
  section: ExportDocument["sections"][number],
  index: number,
  ctx: PdfContext,
  lay: PdfLayout,
): { nodes: ReactElement[]; heightPt: number } {
  let heightPt = 14 + 3 + BODY_PT * LINE_HEIGHT;
  const nodes: ReactElement[] = [
    plainText(section.title, lay.font, {
      key: `heading-${String(index)}`,
      bold: true,
      minPresenceAhead: HEADING_MIN_PRESENCE,
      style: { marginTop: 14, marginBottom: 3 },
    }),
  ];
  if (section.instructionsMd !== null && section.instructionsMd !== "") {
    ctx.where = { part: "sectionInstructions", section: section.title };
    const rich = richText(section.instructionsMd, ctx, {
      font: lay.font,
      widthPt: lay.contentWidth,
      italic: true,
    });
    nodes.push(<View key={`instructions-${String(index)}`}>{rich.nodes}</View>);
    heightPt += rich.heightPt;
  }
  return { nodes, heightPt };
}

/** An item's element and its estimated height (the document splits very long flows by it). */
export interface PlacedItem {
  node: ReactElement;
  heightPt: number;
}

/** The number in its column, then the item's body. */
export function itemShell(
  item: ExportItem,
  body: ReactElement[],
  contentHeightPt: number,
  lay: PdfLayout,
  firstLineLiftPt = 0,
): PlacedItem {
  const heightPt = contentHeightPt + ITEM_GAP;
  const whole = keepsWhole(heightPt, lay);
  const node = (
    <View
      key={item.itemId}
      id={`q-${String(item.number)}`}
      // Never `wrap={undefined}`: React-PDF reads a present prop as the answer "no".
      {...(whole ? { wrap: false } : {})}
      style={{ flexDirection: "row", marginBottom: ITEM_GAP }}
    >
      <Text
        style={textStyle(pdfFontFamily(lay.font), BODY_PT, {
          width: NUMBER_WIDTH,
          textAlign: "right",
          marginRight: NUMBER_GAP,
          marginTop: firstLineLiftPt,
        })}
      >{`${String(item.number)}.`}</Text>
      <View style={{ flexGrow: 1, flexShrink: 1 }}>{body}</View>
    </View>
  );
  return { node, heightPt };
}

/** The width left for an item's text after its number column. */
export const bodyWidth = (lay: PdfLayout): number => lay.contentWidth - NUMBER_COLUMN;

function optionRows(
  item: McItem,
  ctx: PdfContext,
  lay: PdfLayout,
): { nodes: ReactElement[]; heightPt: number } {
  const options = item.options ?? [];
  const columns = item.columns;
  const cell = (bodyWidth(lay) - OPTION_GAP * (columns - 1)) / columns;
  const textWidth = cell - LABEL_WIDTH - LABEL_GAP;
  const rows: ReactElement[] = [];
  let heightPt = 0;
  for (let from = 0; from < options.length; from += columns) {
    const group = options.slice(from, from + columns);
    let rowHeight = 0;
    const cells = group.map((option, index) => {
      ctx.where = { part: "option", number: item.number, label: option.label };
      const rich = richText(option.textMd, ctx, {
        font: lay.font,
        widthPt: textWidth,
        inline: true,
      });
      rowHeight = Math.max(rowHeight, rich.heightPt);
      return (
        <View
          key={option.label}
          style={{
            width: cell,
            flexDirection: "row",
            marginRight: index < columns - 1 ? OPTION_GAP : 0,
          }}
        >
          <Text
            style={textStyle(pdfFontFamily(lay.font), BODY_PT, {
              width: LABEL_WIDTH,
              marginRight: LABEL_GAP,
              marginTop: rich.firstLineLiftPt,
            })}
          >{`${option.label}.`}</Text>
          <View style={{ width: textWidth }}>{rich.nodes}</View>
        </View>
      );
    });
    rows.push(
      <View
        key={`row-${String(from)}`}
        wrap={false}
        style={{ flexDirection: "row", marginBottom: 2 }}
      >
        {cells}
      </View>,
    );
    heightPt += Math.max(rowHeight, BODY_PT * LINE_HEIGHT) + 2;
  }
  return { nodes: rows, heightPt };
}

/** The pilihan ganda body under the stem, or nothing when there are no options. */
function mcBody(
  item: McItem,
  ctx: PdfContext,
  lay: PdfLayout,
): { node: ReactElement; heightPt: number } | null {
  if (item.options === undefined || item.options.length === 0) return null;
  const options = optionRows(item, ctx, lay);
  return {
    node: (
      <View key="options" style={{ marginTop: PARAGRAPH_GAP }}>
        {options.nodes}
      </View>
    ),
    heightPt: options.heightPt + PARAGRAPH_GAP,
  };
}

/** The isian singkat body: space for the working on hitungan, then the line to fill in. */
function shortAnswerBody(
  item: ShortAnswerItem,
  ctx: PdfContext,
  lay: PdfLayout,
): { node: ReactElement; heightPt: number } {
  ctx.where = { part: "answer", number: item.number };
  const line = richText(item.answerLineMd, ctx, {
    font: lay.font,
    widthPt: bodyWidth(lay),
    inline: true,
  });
  const spacePt = WORKING_LINES * BODY_PT * LINE_HEIGHT;
  const workingPt = item.hitungan ? BODY_PT * LINE_HEIGHT + spacePt : 0;
  return {
    node: (
      <View key="short-answer" style={{ marginTop: PARAGRAPH_GAP }}>
        {item.hitungan && (
          <View>
            {plainText(WORKING_LABEL, lay.font)}
            <View style={{ height: spacePt }} />
          </View>
        )}
        <View>{line.nodes}</View>
      </View>
    ),
    heightPt: line.heightPt + workingPt + PARAGRAPH_GAP,
  };
}

// The width of a tick column, enough for "Tidak sesuai" on two lines.
const TICK_WIDTH = 54;
const RULE = 0.75;
const CELL_PAD = 4;

/** Lettered options under the "choose all" line. */
function chooseAllBody(
  item: ComplexChoiceItem,
  ctx: PdfContext,
  lay: PdfLayout,
): { node: ReactElement; heightPt: number } {
  const textWidth = bodyWidth(lay) - LABEL_WIDTH - LABEL_GAP;
  let heightPt = BODY_PT * LINE_HEIGHT + PARAGRAPH_GAP;
  const rows = item.statements.map((statement) => {
    const rich = richText(statement.textMd, ctx, {
      font: lay.font,
      widthPt: textWidth,
      inline: true,
    });
    heightPt += Math.max(rich.heightPt, BODY_PT * LINE_HEIGHT) + 2;
    return (
      <View
        key={statement.label}
        wrap={false}
        style={{ flexDirection: "row", marginBottom: 2 }}
      >
        <Text
          style={textStyle(pdfFontFamily(lay.font), BODY_PT, {
            width: LABEL_WIDTH,
            marginRight: LABEL_GAP,
            marginTop: rich.firstLineLiftPt,
          })}
        >{`${statement.label}.`}</Text>
        <View style={{ width: textWidth }}>{rich.nodes}</View>
      </View>
    );
  });
  return {
    node: (
      <View key="complex-choice" style={{ marginTop: PARAGRAPH_GAP }}>
        {plainText(CHOOSE_ALL, lay.font)}
        {rows}
      </View>
    ),
    heightPt,
  };
}

/** The statements as a table with an empty cell to tick in each column. */
function statementTable(
  item: ComplexChoiceItem,
  ctx: PdfContext,
  lay: PdfLayout,
): { node: ReactElement; heightPt: number } {
  const statementWidth = bodyWidth(lay) - TICK_WIDTH * item.tickColumns.length;
  const cellStyle = (width: number) => ({
    width,
    padding: CELL_PAD,
    borderRightWidth: RULE,
    borderBottomWidth: RULE,
    borderColor: "#000000",
  });
  const centred = { style: { textAlign: "center" as const } };
  let heightPt = BODY_PT * LINE_HEIGHT * 2 + CELL_PAD * 2 + PARAGRAPH_GAP;
  const header = (
    <View key="head" wrap={false} style={{ flexDirection: "row" }}>
      <View style={cellStyle(statementWidth)}>
        {plainText(STATEMENT_HEADING, lay.font, { bold: true })}
      </View>
      {item.tickColumns.map((column) => (
        <View key={column} style={cellStyle(TICK_WIDTH)}>
          {plainText(column, lay.font, { bold: true, ...centred })}
        </View>
      ))}
    </View>
  );
  const rows = item.statements.map((statement) => {
    const rich = richText(`${statement.label}. ${statement.textMd}`, ctx, {
      font: lay.font,
      widthPt: statementWidth - CELL_PAD * 2,
      inline: true,
    });
    heightPt += Math.max(rich.heightPt, BODY_PT * LINE_HEIGHT) + CELL_PAD * 2;
    return (
      <View key={statement.label} wrap={false} style={{ flexDirection: "row" }}>
        <View style={cellStyle(statementWidth)}>{rich.nodes}</View>
        {item.tickColumns.map((column) => (
          <View key={column} style={cellStyle(TICK_WIDTH)} />
        ))}
      </View>
    );
  });
  return {
    node: (
      <View
        key="complex-choice"
        style={{
          marginTop: PARAGRAPH_GAP,
          borderLeftWidth: RULE,
          borderTopWidth: RULE,
          borderColor: "#000000",
        }}
      >
        {header}
        {rows}
      </View>
    ),
    heightPt,
  };
}

/** The PG kompleks body. */
function complexChoiceBody(item: ComplexChoiceItem, ctx: PdfContext, lay: PdfLayout) {
  ctx.where = { part: "stem", number: item.number };
  return item.tickColumns.length === 0
    ? chooseAllBody(item, ctx, lay)
    : statementTable(item, ctx, lay);
}

// The width of the column the letter is written in: enough for its heading on one line.
const PICK_WIDTH = TICK_WIDTH;

/** The menjodohkan body: premises with a blank to write in, beside the responses. */
function matchingBody(item: MatchingItem, ctx: PdfContext, lay: PdfLayout) {
  ctx.where = { part: "stem", number: item.number };
  const side = (bodyWidth(lay) - PICK_WIDTH) / 2;
  const widths = [side, PICK_WIDTH, side];
  const cellStyle = (width: number) => ({
    width,
    padding: CELL_PAD,
    borderRightWidth: RULE,
    borderBottomWidth: RULE,
    borderColor: "#000000",
  });
  const entry = (value: { label: string; textMd: string } | undefined) =>
    value
      ? richText(`${value.label}. ${value.textMd}`, ctx, {
          font: lay.font,
          widthPt: side - CELL_PAD * 2,
          inline: true,
        })
      : undefined;
  const instruction = plainText(MATCH_INSTRUCTION, lay.font);
  // The instruction may wrap onto a second line.
  let heightPt = BODY_PT * LINE_HEIGHT * 3 + CELL_PAD * 2 + PARAGRAPH_GAP;
  const header = (
    <View key="head" wrap={false} style={{ flexDirection: "row" }}>
      {MATCH_HEADINGS.map((heading, i) => (
        <View key={heading} style={cellStyle(widths[i])}>
          {plainText(heading, lay.font, { bold: true })}
        </View>
      ))}
    </View>
  );
  const rows = matchingRows(item).map(({ premise, response }) => {
    const left = entry(premise);
    const right = entry(response);
    heightPt +=
      Math.max(left?.heightPt ?? 0, right?.heightPt ?? 0, BODY_PT * LINE_HEIGHT) +
      CELL_PAD * 2;
    return (
      <View key={response.label} wrap={false} style={{ flexDirection: "row" }}>
        <View style={cellStyle(side)}>{left?.nodes}</View>
        <View style={cellStyle(PICK_WIDTH)} />
        <View style={cellStyle(side)}>{right?.nodes}</View>
      </View>
    );
  });
  return {
    node: (
      <View key="matching" style={{ marginTop: PARAGRAPH_GAP }}>
        {instruction}
        <View
          style={{
            borderLeftWidth: RULE,
            borderTopWidth: RULE,
            borderColor: "#000000",
          }}
        >
          {header}
          {rows}
        </View>
      </View>
    ),
    heightPt,
  };
}

/** The two-tier body: the options, then the reasons under their label. */
function twoTierBody(item: TwoTierItem, ctx: PdfContext, lay: PdfLayout) {
  const tier = (layout: TwoTierItem["answerTier"]) =>
    mcBody({ ...layout, number: item.number }, ctx, lay);
  const answers = tier(item.answerTier);
  const reasons = tier(item.reasonTier);
  return {
    node: (
      <View key="two-tier">
        <View key="answers">{answers?.node}</View>
        <View key="label" style={{ marginTop: PARAGRAPH_GAP }}>
          {plainText(REASON_LABEL, lay.font, { bold: true })}
        </View>
        <View key="reasons">{reasons?.node}</View>
      </View>
    ),
    heightPt:
      (answers?.heightPt ?? 0) +
      (reasons?.heightPt ?? 0) +
      BODY_PT * LINE_HEIGHT +
      PARAGRAPH_GAP,
  };
}

// The height of one ruled answer line.
const ANSWER_LINE = 20;

/** The uraian body: ruled lines to write on. */
function essayBody(item: EssayItem): { node: ReactElement; heightPt: number } {
  return {
    node: (
      <View key="essay" style={{ marginTop: PARAGRAPH_GAP }}>
        {Array.from({ length: item.lines }, (_, index) => (
          <View
            key={index}
            wrap={false}
            style={{
              height: ANSWER_LINE,
              borderBottomWidth: RULE,
              borderColor: "#000000",
            }}
          />
        ))}
      </View>
    ),
    heightPt: item.lines * ANSWER_LINE + PARAGRAPH_GAP,
  };
}

/** What a set shares, above its first question; a page break never separates it from that. */
export function stimulusBlock(
  item: ExportItem,
  ctx: PdfContext,
  lay: PdfLayout,
): PlacedItem | null {
  const stimulus = item.stimulus;
  if (!stimulus) return null;
  ctx.where = { part: "stem", number: item.number };
  const heading = richText(stimulus.heading, ctx, {
    font: lay.font,
    widthPt: lay.contentWidth,
    bold: true,
  });
  const body = richText(stimulus.bodyMd, ctx, {
    font: lay.font,
    widthPt: lay.contentWidth,
  });
  const figure = stimulus.figure && figureBlock(stimulus.figure, lay, lay.contentWidth);
  const heightPt =
    heading.heightPt +
    body.heightPt +
    (figure ? figure.heightPt + PARAGRAPH_GAP : 0) +
    ITEM_GAP;
  const whole = keepsWhole(heightPt, lay);
  return {
    node: (
      <View
        key={`stimulus-${item.itemId}`}
        {...(whole ? { wrap: false } : {})}
        minPresenceAhead={HEADING_MIN_PRESENCE}
        style={{ marginBottom: ITEM_GAP }}
      >
        {heading.nodes}
        {body.nodes}
        {figure && (
          <View wrap={false} style={{ marginTop: PARAGRAPH_GAP }}>
            {figure.node}
          </View>
        )}
      </View>
    ),
    heightPt,
  };
}

/** One numbered question: stem, then its type's body. */
export function paperItem(item: ExportItem, ctx: PdfContext, lay: PdfLayout): PlacedItem {
  ctx.where = { part: "stem", number: item.number };
  const stem = richText(item.stemMd, ctx, { font: lay.font, widthPt: bodyWidth(lay) });
  const figure = withPicture(
    item.picture,
    item.figure && figureBlock(item.figure, lay, bodyWidth(lay)),
    bodyWidth(lay),
  );
  const head = stemWithFigure(stem, figure, lay);
  const body: ReactElement[] = [head.node];
  let heightPt = head.heightPt;
  const rounding = roundingLine(item);
  if (rounding !== undefined) {
    body.push(
      <View key="rounding" style={{ marginTop: PARAGRAPH_GAP }}>
        {plainText(rounding, lay.font)}
      </View>,
    );
    heightPt += BODY_PT * LINE_HEIGHT + PARAGRAPH_GAP;
  }
  const typed = matchType<ExportItem, ReturnType<typeof mcBody>>(item, {
    multiple_choice: (mc) => mcBody(mc, ctx, lay),
    short_answer: (short) => shortAnswerBody(short, ctx, lay),
    complex_choice: (complex) => complexChoiceBody(complex, ctx, lay),
    essay: essayBody,
    matching: (matching) => matchingBody(matching, ctx, lay),
    two_tier: (tiers) => twoTierBody(tiers, ctx, lay),
  });
  if (typed) {
    body.push(typed.node);
    heightPt += typed.heightPt;
  }
  return itemShell(item, body, heightPt, lay, stem.firstLineLiftPt);
}
