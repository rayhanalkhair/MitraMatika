import {
  path,
  polygonPath,
  type FigureScene,
  type Point,
  type SceneNode,
} from "../scene";
import type { FigureOf, Measure } from "../spec";
import {
  centroid,
  dashedLine,
  fit,
  heightFor,
  labelToward,
  mid,
  rightAngleMark,
  sub,
  WIDTH,
} from "./shared";

type Figure = FigureOf<"quadrilateral">;

// Keeps a ratio drawable: a very long shape would leave no room for its labels.
const bounded = (ratio: number) => Math.min(3, Math.max(1 / 3, ratio));

const ratioOf = (a: number | undefined, b: number | undefined, fallback: number) =>
  a !== undefined && b !== undefined ? bounded(a / b) : fallback;

/** The corners A to D, anticlockwise from the bottom left (A at the left for a diamond). */
function corners(figure: Figure): Point[] {
  const side = (i: number) => figure.sides?.[i]?.length;
  const diagonal = (i: number) => figure.diagonals?.[i]?.length;
  switch (figure.shape) {
    case "square":
      return box(1, 1);
    case "rectangle":
      return box(ratioOf(side(0) ?? side(2), side(1) ?? side(3), 1.6), 1);
    case "parallelogram": {
      const width = ratioOf(side(0) ?? side(2), side(1) ?? side(3), 1.5);
      return slanted(width, 1, figure.angle ?? 65);
    }
    case "rhombus": {
      if (diagonal(0) === undefined && diagonal(1) === undefined) {
        return slanted(1, 1, figure.angle ?? 60);
      }
      const across = ratioOf(diagonal(0), diagonal(1), 1.4);
      return diamond(across, 1, 0.5);
    }
    case "kite":
      return diamond(ratioOf(diagonal(0), diagonal(1), 0.65), 1, 0.33);
    case "trapezoid": {
      const bottom = side(0) ?? 1.7 * (side(2) ?? 1);
      const top = side(2) ?? bottom * 0.6;
      const height = figure.height?.length ?? Math.min(top, bottom) * 0.75;
      const w = bounded(bottom / height);
      const t = (top / bottom) * w;
      return [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: (w + t) / 2, y: 1 },
        { x: (w - t) / 2, y: 1 },
      ];
    }
  }
}

function box(w: number, h: number): Point[] {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

function slanted(base: number, side: number, angle: number): Point[] {
  const rad = (angle * Math.PI) / 180;
  const dx = side * Math.cos(rad);
  const dy = side * Math.sin(rad);
  return [
    { x: 0, y: 0 },
    { x: base, y: 0 },
    { x: base + dx, y: dy },
    { x: dx, y: dy },
  ];
}

// AC across, BD down; `cross` is how far below the top the two meet, as a share of BD.
function diamond(across: number, down: number, cross: number): Point[] {
  const meet = down * (1 - cross);
  return [
    { x: 0, y: meet },
    { x: across / 2, y: 0 },
    { x: across, y: meet },
    { x: across / 2, y: down },
  ];
}

const isDiamond = (figure: Figure) =>
  figure.shape === "kite" ||
  (figure.shape === "rhombus" && figure.diagonals?.some((d) => d.length !== undefined));

export function layoutQuadrilateral(figure: Figure): FigureScene {
  const model = corners(figure);
  const room = WIDTH - 104;
  const inner = heightFor(model, room, isDiamond(figure) ? 220 : 170);
  const height = inner + 60;
  const place = fit(model, { left: 52, top: 30, width: room, height: inner });
  const points = model.map(place);
  const centre = centroid(points);
  const nodes: SceneNode[] = [path(polygonPath(points))];

  points.forEach((point, i) => {
    nodes.push(labelToward(point, sub(point, centre), figure.points[i]));
    const measure: Measure | undefined = figure.sides?.[i];
    if (measure?.label) {
      const middle = mid(point, points[(i + 1) % 4]);
      nodes.push(labelToward(middle, sub(middle, centre), measure.label));
    }
  });

  if (figure.shape === "square" || figure.shape === "rectangle") {
    nodes.push(rightAngleMark(points[0], points[1], points[3]));
  }

  const [first, second] = [figure.diagonals?.[0], figure.diagonals?.[1]];
  const drawn = isDiamond(figure);
  if (first ?? (drawn ? true : undefined)) {
    nodes.push(dashedLine(points[0], points[2]));
  }
  if (second ?? (drawn ? true : undefined)) {
    nodes.push(dashedLine(points[1], points[3]));
  }
  // A label sits a quarter of the way along its diagonal, clear of where the two cross.
  if (first?.label) {
    const at = mid(points[0], mid(points[0], points[2]));
    // Off the line, on its upper side.
    const along = sub(points[2], points[0]);
    nodes.push(labelToward(at, { x: along.y, y: -along.x }, first.label, 9));
  }
  if (second?.label) {
    const at = mid(points[3], mid(points[1], points[3]));
    nodes.push(labelToward(at, { x: 1, y: 0 }, second.label, 6));
  }

  if (figure.height) {
    // From corner D straight down to the base.
    const foot = { x: points[3].x, y: points[0].y };
    nodes.push(
      dashedLine(points[3], foot),
      rightAngleMark(foot, points[1], points[3], 8),
    );
    if (figure.height.label) {
      nodes.push(
        labelToward(mid(points[3], foot), { x: 1, y: 0 }, figure.height.label, 5),
      );
    }
  }
  return { width: WIDTH, height, nodes };
}
