// One figure spec to what a renderer draws: a scene of primitives, or a table. Pure: numbers in,
// numbers out, so the screen, the PDF and Word draw the same figure.
import type { FigureScene } from "../scene";
import type { FigureSpec } from "../spec";
import { layoutAngle } from "./angle";
import { layoutBarChart, layoutLineChart, layoutPieChart } from "./charts";
import { layoutCircle } from "./circle";
import { layoutCoordinate } from "./coordinate";
import { layoutNumberLine } from "./number-line";
import { layoutQuadrilateral } from "./quadrilateral";
import { layoutSolid } from "./solid";
import { tableBlock, type TableBlock } from "./table";
import { layoutTriangle } from "./triangle";

export type FigureLayout =
  { type: "scene"; scene: FigureScene } | { type: "table"; table: TableBlock };

const scene = (value: FigureScene): FigureLayout => ({ type: "scene", scene: value });

export function layoutFigure(figure: FigureSpec): FigureLayout {
  switch (figure.kind) {
    case "triangle":
      return scene(layoutTriangle(figure));
    case "quadrilateral":
      return scene(layoutQuadrilateral(figure));
    case "circle":
      return scene(layoutCircle(figure));
    case "angle":
      return scene(layoutAngle(figure));
    case "solid":
      return scene(layoutSolid(figure));
    case "coordinate":
      return scene(layoutCoordinate(figure));
    case "number_line":
      return scene(layoutNumberLine(figure));
    case "table":
      return { type: "table", table: tableBlock(figure) };
    case "bar_chart":
      return scene(layoutBarChart(figure));
    case "pie_chart":
      return scene(layoutPieChart(figure));
    case "line_chart":
      return scene(layoutLineChart(figure));
  }
}

export type { TableBlock };
