// The answer key: a bordered table No / Jawaban / Skor with a Total row (render-html.ts is the model).
import { View } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import {
  essayKeyLines,
  essayKeys,
  keyRows,
  type ExportDocument,
  type KeyRow,
} from "../document-model";
import { ESSAY_KEY_HEADING } from "../layouts/essay";
import { formatPoints } from "../render-html";
import type { PdfContext, PdfLayout } from "./context";
import { plainText, richText } from "./rich";

const BORDER = 0.75;
const COLUMNS = [0.25, 0.4, 0.35] as const;
const NUMBER_WIDTH = 24;

export function keyTable(
  doc: ExportDocument,
  ctx: PdfContext,
  lay: PdfLayout,
): ReactElement {
  const rows = keyRows(doc);
  const total = rows.reduce((sum, row) => sum + Math.round(row.points * 100), 0) / 100;
  const tableWidth = lay.contentWidth * 0.7;
  const [no, answer, score] = COLUMNS.map((share) => tableWidth * share);
  const cellOf = (content: ReactElement, width: number, key: string): ReactElement => (
    <View
      key={key}
      style={{
        width,
        paddingVertical: 3,
        paddingHorizontal: 10,
        borderRightWidth: BORDER,
        borderBottomWidth: BORDER,
        borderColor: "#000000",
      }}
    >
      {content}
    </View>
  );
  const cell = (text: string, width: number, key: string, bold = false): ReactElement =>
    cellOf(
      plainText(text, lay.font, { bold, style: { textAlign: "center" } }),
      width,
      key,
    );
  // A value with math is typeset; an option letter stays plain text.
  const answerCell = (row: KeyRow): ReactElement => {
    if (row.note) {
      return cellOf(
        <View>
          {plainText(row.answer, lay.font, { style: { textAlign: "center" } })}
          {plainText(row.note, lay.font, {
            fontSize: 9,
            style: { textAlign: "center" },
          })}
        </View>,
        answer,
        "answer",
      );
    }
    if (!row.rich) return cell(row.answer, answer, "answer");
    ctx.where = { part: "answer", number: row.number };
    const rich = richText(row.answer, ctx, {
      font: lay.font,
      widthPt: answer - 20,
      inline: true,
    });
    return cellOf(
      <View>
        <View style={{ alignItems: "center" }}>{rich.nodes}</View>
        {row.rule !== undefined &&
          plainText(row.rule, lay.font, {
            fontSize: 9,
            style: { textAlign: "center" },
          })}
      </View>,
      answer,
      "answer",
    );
  };
  const line = (cells: ReactElement[], key: string): ReactElement => (
    <View key={key} wrap={false} style={{ flexDirection: "row" }}>
      {cells}
    </View>
  );
  return (
    <View
      key="key-table"
      style={{
        alignSelf: "center",
        marginVertical: 10,
        width: tableWidth,
        borderLeftWidth: BORDER,
        borderTopWidth: BORDER,
        borderColor: "#000000",
      }}
    >
      {line(
        [
          cell("No", no, "no", true),
          cell("Jawaban", answer, "answer", true),
          cell("Skor", score, "score", true),
        ],
        "head",
      )}
      {rows.map((row) =>
        line(
          [
            cell(String(row.number), no, "no"),
            answerCell(row),
            cell(formatPoints(row.points), score, "score"),
          ],
          `row-${String(row.number)}`,
        ),
      )}
      {line(
        [
          cell("Total", no + answer, "total", true),
          cell(formatPoints(total), score, "sum", true),
        ],
        "total",
      )}
    </View>
  );
}

/** The model answer and key points of each uraian, under the key table. */
export function essayKeyBlocks(
  doc: ExportDocument,
  ctx: PdfContext,
  lay: PdfLayout,
): ReactElement[] {
  const keys = essayKeys(doc);
  if (keys.length === 0) return [];
  const blocks = keys.map((key) => {
    ctx.where = { part: "answer", number: key.number };
    const lines = [key.answerMd, ...essayKeyLines(key)].map((line, index) => {
      const rich = richText(line, ctx, {
        font: lay.font,
        widthPt: lay.contentWidth - NUMBER_WIDTH,
        inline: true,
      });
      return (
        <View key={String(index)} style={{ marginBottom: 2 }}>
          {rich.nodes}
        </View>
      );
    });
    return (
      <View key={`essay-key-${String(key.number)}`} style={{ flexDirection: "row" }}>
        <View style={{ width: NUMBER_WIDTH }}>
          {plainText(`${String(key.number)}.`, lay.font)}
        </View>
        <View style={{ width: lay.contentWidth - NUMBER_WIDTH, marginBottom: 6 }}>
          {lines}
        </View>
      </View>
    );
  });
  return [
    <View key="essay-key-heading" style={{ marginBottom: 6 }}>
      {plainText(ESSAY_KEY_HEADING, lay.font, { bold: true })}
    </View>,
    ...blocks,
  ];
}
