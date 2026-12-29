// The solutions: each question with "Jawaban: X. <option text>" and its numbered steps.
import { Text, View } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import { solutionAnswer, solutionExtras, type ExportItem } from "../document-model";
import { parseRich, type RichBlock } from "../rich-blocks";
import type { PdfContext, PdfLayout } from "./context";
import { figureBlock, stemWithFigure, withPicture } from "./figure";
import { pdfFontFamily } from "./fonts";
import { bodyWidth, itemShell, type PlacedItem } from "./paper";
import { richBlocks, richText } from "./rich";
import { BODY_PT, STEP_INDENT, textStyle } from "./styles";

/** "Jawaban: B. " and the text of the correct option, or the value, as one bold paragraph. */
function answerBlocks(item: ExportItem, ctx: PdfContext): RichBlock[] {
  const value = solutionAnswer(item);
  const separator = value.markdown === undefined ? "" : value.separator;
  const lead: RichBlock = {
    kind: "paragraph",
    runs: [
      {
        kind: "text",
        text: `Jawaban: ${value.lead}${separator}`,
        bold: true,
        italic: false,
        sup: false,
      },
    ],
  };
  if (value.markdown === undefined) return [lead];
  ctx.where =
    value.label === undefined
      ? { part: "answer", number: item.number }
      : { part: "option", number: item.number, label: value.label };
  const first = parseRich(value.markdown, true).at(0);
  if (first?.kind !== "paragraph") return [lead];
  return [{ kind: "paragraph", runs: [...lead.runs, ...first.runs] }];
}

export function solutionItem(
  item: ExportItem,
  ctx: PdfContext,
  lay: PdfLayout,
): PlacedItem {
  const width = bodyWidth(lay);
  ctx.where = { part: "stem", number: item.number };
  const stem = richText(item.stemMd, ctx, { font: lay.font, widthPt: width });
  const answer = richBlocks(answerBlocks(item, ctx), ctx, {
    font: lay.font,
    widthPt: width,
    bold: true,
    inline: true,
  });
  const figure = withPicture(
    item.picture,
    item.figure && figureBlock(item.figure, lay, width),
    width,
  );
  const head = stemWithFigure(stem, figure, lay);
  const body: ReactElement[] = [
    head.node,
    <View key="answer" style={{ marginVertical: 2 }}>
      {answer.nodes}
    </View>,
  ];
  let heightPt = head.heightPt + answer.heightPt + 4;
  solutionExtras(item).forEach((line, index) => {
    ctx.where = { part: "answer", number: item.number };
    const rich = richText(line, ctx, { font: lay.font, widthPt: width, inline: true });
    heightPt += rich.heightPt + 2;
    body.push(
      <View key={`extra-${String(index)}`} style={{ marginBottom: 2 }}>
        {rich.nodes}
      </View>,
    );
  });
  const stepWidth = width - STEP_INDENT;
  item.steps.forEach((step, index) => {
    ctx.where = { part: "step", number: item.number, step: index + 1 };
    const rich = richText(step, ctx, {
      font: lay.font,
      widthPt: stepWidth,
      inline: true,
    });
    heightPt += rich.heightPt + 2;
    body.push(
      <View
        key={`step-${String(index)}`}
        style={{ flexDirection: "row", marginBottom: 2 }}
      >
        <Text
          style={textStyle(pdfFontFamily(lay.font), BODY_PT, {
            width: STEP_INDENT - 4,
            textAlign: "right",
            marginRight: 4,
            marginTop: rich.firstLineLiftPt,
          })}
        >{`${String(index + 1)}.`}</Text>
        <View style={{ width: stepWidth }}>{rich.nodes}</View>
      </View>,
    );
  });
  return itemShell(item, body, heightPt, lay, stem.firstLineLiftPt);
}
