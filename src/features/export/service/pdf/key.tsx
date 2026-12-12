// The answer key: a bordered table No / Jawaban / Skor with a Total row (render-html.ts is the model).
import { View } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { keyRows, type ExportDocument, type KeyRow } from "../document-model";
import { formatPoints } from "../render-html";
import type { PdfContext, PdfLayout } from "./context";
import { plainText, richText } from "./rich";

const BORDER = 0.75;
const COLUMNS = [0.25, 0.4, 0.35] as const;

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
      <View style={{ alignItems: "center" }}>{rich.nodes}</View>,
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
