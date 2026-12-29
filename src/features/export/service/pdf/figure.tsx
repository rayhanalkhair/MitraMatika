// A figure in the PDF: the scene as React-PDF's Svg primitives, or a ruled table. The drawing's
// text uses the fonts the document embeds, split by which one has each character, like the prose.
import { Circle, G, Image, Line, Path, Rect, Svg, Text, View } from "@react-pdf/renderer";
import type { ReactElement } from "react";
import type { TableBlock } from "@/features/figures/layout";
import type { FigureScene, SceneNode } from "@/features/figures/scene";
import type { TemplateFont } from "@/features/templates";
import type { ExportItem, ExportFigure } from "../document-model";
import { FIGURE_MAX_PT, PRINT_PAINT } from "../figure-paint";
import { xmlSafe } from "../xml";
import type { PdfLayout } from "./context";
import { splitByCoverage } from "./fonts";
import { plainText, type Rich } from "./rich";
import { BODY_PT, LINE_HEIGHT, PARAGRAPH_GAP, WHOLE_ITEM_SHARE } from "./styles";
import { estimateWidth } from "./text-width";

/** A CSS pixel of the drawing in points. */
const PT_PER_PX = 0.75;
const CELL_PAD = 4;
const RULE = 0.75;

export interface FigureBlock {
  node: ReactElement;
  heightPt: number;
}

/** No font has a glyph for it, and Svg text cannot hold a formula box. */
const SPELLED: Record<string, string> = { "∉": "bukan ∈" };

function sceneText(
  node: Extract<SceneNode, { t: "text" }>,
  font: TemplateFont,
  key: number,
): ReactElement[] {
  const text = xmlSafe(node.text).replace(/∉/g, (c) => SPELLED[c]);
  const runs = splitByCoverage(text, font).flatMap((run) =>
    run.kind === "text" ? [run] : [],
  );
  const widths = runs.map((run) => estimateWidth(run.text, run.family, node.size));
  const total = widths.reduce((sum, width) => sum + width, 0);
  // One font: the anchor does the placing. Several: each run starts where the one before ends.
  const single = runs.length === 1;
  let x = node.x;
  if (!single && node.anchor !== "start") {
    x -= node.anchor === "end" ? total : total / 2;
  }
  return runs.map((run, index) => {
    const at = single ? node.x : x;
    x += widths[index];
    return (
      <Text
        key={`${String(key)}-${String(index)}`}
        x={at}
        y={node.y}
        textAnchor={single ? node.anchor : "start"}
        fill={PRINT_PAINT.ink}
        style={{ fontFamily: run.family, fontSize: node.size }}
      >
        {run.text}
      </Text>
    );
  });
}

function paint(node: Extract<SceneNode, { t: "path" | "line" | "rect" | "circle" }>) {
  return {
    fill: PRINT_PAINT[node.fill ?? "none"],
    ...(node.stroke
      ? { stroke: PRINT_PAINT[node.stroke], strokeWidth: node.strokeWidth ?? 1 }
      : {}),
    ...(node.dash ? { strokeDasharray: node.dash.join(" ") } : {}),
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

function shape(node: SceneNode, font: TemplateFont, key: number): ReactElement[] {
  switch (node.t) {
    case "path":
      return [<Path key={key} d={node.d} {...paint(node)} />];
    case "line":
      return [
        <Line
          key={key}
          x1={node.x1}
          y1={node.y1}
          x2={node.x2}
          y2={node.y2}
          {...paint(node)}
        />,
      ];
    case "rect":
      return [
        <Rect
          key={key}
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          {...paint(node)}
        />,
      ];
    case "circle":
      return [<Circle key={key} cx={node.cx} cy={node.cy} r={node.r} {...paint(node)} />];
    case "text":
      return sceneText(node, font, key);
    case "g":
      return [
        <G key={key}>
          {node.children.flatMap((child, index) => shape(child, font, index))}
        </G>,
      ];
  }
}

function drawing(scene: FigureScene, font: TemplateFont, widthPt: number): FigureBlock {
  const width = Math.min(FIGURE_MAX_PT, scene.width * PT_PER_PX, widthPt);
  const height = (width * scene.height) / scene.width;
  return {
    node: (
      <Svg
        viewBox={`0 0 ${String(scene.width)} ${String(scene.height)}`}
        style={{ width, height }}
      >
        {scene.nodes.flatMap((node, index) => shape(node, font, index))}
      </Svg>
    ),
    heightPt: height,
  };
}

function table(block: TableBlock, lay: PdfLayout, widthPt: number): FigureBlock {
  const column = widthPt / block.headers.length;
  let heightPt = 0;
  const row = (cells: string[], key: string, bold: boolean): ReactElement => {
    const lines = Math.max(
      1,
      ...cells.map((cell) =>
        Math.ceil(
          estimateWidth(cell, "LiberationSerif", BODY_PT) / (column - CELL_PAD * 2),
        ),
      ),
    );
    heightPt += lines * BODY_PT * LINE_HEIGHT + CELL_PAD * 2;
    return (
      <View key={key} wrap={false} style={{ flexDirection: "row" }}>
        {cells.map((cell, index) => (
          <View
            key={index}
            style={{
              width: column,
              padding: CELL_PAD,
              borderRightWidth: RULE,
              borderBottomWidth: RULE,
              borderColor: PRINT_PAINT.ink,
            }}
          >
            {plainText(cell, lay.font, { bold })}
          </View>
        ))}
      </View>
    );
  };
  const rows = [
    row(block.headers, "head", true),
    ...block.rows.map((cells, index) => row(cells, `row-${String(index)}`, false)),
  ];
  return {
    node: (
      <View
        style={{
          width: widthPt,
          borderLeftWidth: RULE,
          borderTopWidth: RULE,
          borderColor: PRINT_PAINT.ink,
        }}
      >
        {rows}
      </View>
    ),
    heightPt,
  };
}

export function figureBlock(
  figure: ExportFigure,
  lay: PdfLayout,
  widthPt: number,
): FigureBlock {
  return figure.type === "table"
    ? table(figure.table, lay, widthPt)
    : drawing(figure.scene, lay.font, widthPt);
}

/** The widest a decorative picture prints, in points (about 53 mm). */
const PICTURE_PT = 150;

/**
 * A question's decorative picture at reduced width, above its figure when it has both. React-PDF's
 * Image has no alt prop.
 */
export function withPicture(
  picture: ExportItem["picture"],
  figure: FigureBlock | undefined,
  widthPt: number,
): FigureBlock | undefined {
  if (!picture) return figure;
  const width = Math.min(PICTURE_PT, widthPt);
  const height = (width * picture.height) / picture.width;
  const node = (
    // React-PDF's Image, not an HTML <img>: it has no alt prop.
    // eslint-disable-next-line jsx-a11y/alt-text
    <Image key="picture" src={picture.dataUri} style={{ width, height }} />
  );
  if (!figure) return { node, heightPt: height };
  return {
    node: (
      <View>
        {node}
        <View style={{ marginTop: PARAGRAPH_GAP }}>{figure.node}</View>
      </View>
    ),
    heightPt: height + PARAGRAPH_GAP + figure.heightPt,
  };
}

/** The stem, and the figure under it: together on one page whenever a page can hold both. */
export function stemWithFigure(
  stem: Rich,
  figure: FigureBlock | undefined,
  lay: PdfLayout,
): FigureBlock {
  if (!figure) {
    return { node: <View key="stem">{stem.nodes}</View>, heightPt: stem.heightPt };
  }
  const heightPt = stem.heightPt + figure.heightPt + PARAGRAPH_GAP * 2;
  const whole = heightPt <= WHOLE_ITEM_SHARE * lay.contentHeight;
  return {
    node: (
      <View key="stem" {...(whole ? { wrap: false } : {})}>
        {stem.nodes}
        <View
          wrap={false}
          style={{ marginTop: PARAGRAPH_GAP, marginBottom: PARAGRAPH_GAP }}
        >
          {figure.node}
        </View>
      </View>
    ),
    heightPt,
  };
}
