import {
  path,
  polygonPath,
  type FigureScene,
  type Point,
  type SceneNode,
} from "../scene";
import { lengthOf, type FigureOf, type Measure } from "../spec";
import { compareSizes, drawnLengths, ratioBetween, sizesOf } from "./proportion";
import {
  add,
  centroid,
  dashedLine,
  fit,
  heightFor,
  labelToward,
  mid,
  rightAngleMark,
  scale,
  sub,
  unit,
  WIDTH,
} from "./shared";

type Figure = FigureOf<"quadrilateral">;

// Keeps a ratio drawable: a very long shape would leave no room for its labels.
const bounded = (ratio: number) => Math.min(3, Math.max(1 / 3, ratio));

const ratioOf = (a: Measure | undefined, b: Measure | undefined, fallback: number) =>
  bounded(ratioBetween(a, b, fallback));

/** The corners A to D, anticlockwise from the bottom left (A at the left for a diamond). */
function corners(figure: Figure): Point[] {
  const sideMeasure = (i: number) => figure.sides?.[i];
  const [ab, bc, cd, da, height] = drawnLengths([
    ...[0, 1, 2, 3].map(sideMeasure),
    figure.height,
  ]);
  // Opposite sides are equal: whichever of the two is measured.
  const either = (i: number) => {
    const own = sideMeasure(i);
    return sizesOf([own])[0] || lengthOf(own) !== undefined ? own : sideMeasure(i + 2);
  };
  switch (figure.shape) {
    case "square":
      return box(1, 1);
    case "rectangle":
      return box(ratioOf(either(0), either(1), 1.6), 1);
    case "parallelogram": {
      const shape = standing(figure, ab ?? cd, bc ?? da, height);
      return shape && keepsOrder(shape, either(0), either(1))
        ? shape
        : slanted(ratioOf(either(0), either(1), 1.5), 1, figure.angle ?? 65);
    }
    case "rhombus": {
      if (!hasDiagonals(figure)) {
        return (
          standing(figure, ab ?? cd, ab, height) ?? slanted(1, 1, figure.angle ?? 60)
        );
      }
      const across = ratioOf(figure.diagonals?.[0], figure.diagonals?.[1], 1.4);
      return diamond(across, 1, 0.5);
    }
    case "kite": {
      // AB = BC and CD = DA: the shorter pair sits on the shorter side of the crossing.
      const [lower, upper] = sizesOf([sideMeasure(0), sideMeasure(2)]);
      const shortBelow =
        compareSizes(lower, upper) === -1 ||
        (ab !== undefined && cd !== undefined && ab < cd);
      const cross = compareSizes(lower, upper) === 0 ? 0.5 : shortBelow ? 0.67 : 0.33;
      return diamond(
        ratioOf(figure.diagonals?.[0], figure.diagonals?.[1], 0.65),
        1,
        cross,
      );
    }
    case "trapezoid": {
      const bottom = ab ?? 1.7 * (cd ?? 1);
      const top = cd ?? bottom * 0.6;
      const w = bounded(bottom / (height ?? Math.min(top, bottom) * 0.75));
      const t = ratioOf(sideMeasure(2), sideMeasure(0), top / bottom) * w;
      return keepingSides(figure, t / w, 1 / w);
    }
  }
}

// Whether the drawn AB and BC keep the order of what their labels say.
function keepsOrder(points: Point[], ab: Measure | undefined, bc: Measure | undefined) {
  const [first, second] = sizesOf([ab, bc]);
  const order = compareSizes(first, second);
  if (order === undefined) return true;
  const [a, b, c] = points;
  const ratio = Math.hypot(b.x - a.x, b.y - a.y) / Math.hypot(c.x - b.x, c.y - b.y);
  if (order === 0) return Math.abs(ratio - 1) < 0.01;
  return order === 1 ? ratio > 1 : ratio < 1;
}

const sideLength = (points: readonly Point[], i: number) => {
  const [a, b] = [points[i], points[(i + 1) % 4]];
  return Math.hypot(b.x - a.x, b.y - a.y);
};

// A trapezoid on a base of 1: the top, the height, and how far the top stands off centre.
const trapezoid = (top: number, height: number, lean: number): Point[] => [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: (1 + top) / 2 + lean, y: height },
  { x: (1 - top) / 2 + lean, y: height },
];

const steps = (from: number, to: number, step: number) =>
  Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

// All four sides to scale, when their labels give them in one ratio and they make a trapezoid.
function toScale(figure: Figure): Point[] | null {
  const [ab, bc, cd, da] = drawnLengths([0, 1, 2, 3].map((i) => figure.sides?.[i]));
  if (ab === undefined || bc === undefined || cd === undefined || da === undefined) {
    return null;
  }
  const gap = ab - cd;
  if (gap === 0 || Math.max(ab, cd) > 3 * Math.min(ab, cd)) return null;
  // How far D stands right of A: from the two legs and the difference of the bases.
  const x = (da * da - bc * bc + gap * gap) / (2 * gap);
  const rise = da * da - x * x;
  if (rise <= (0.1 * ab) ** 2) return null;
  const h = Math.sqrt(rise);
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: (x + cd) / ab, y: h / ab },
    { x: x / ab, y: h / ab },
  ];
}

/**
 * The isosceles trapezoid of the given top and height, unless the labels of its four sides put
 * them in another order: then the nearest shape that keeps it, when one does.
 */
function keepingSides(figure: Figure, top: number, height: number): Point[] {
  const sizes = sizesOf([0, 1, 2, 3].map((i) => figure.sides?.[i]));
  const orders = sizes.flatMap((a, i) =>
    sizes.flatMap((b, j) => {
      const order = j > i ? compareSizes(a, b) : undefined;
      return order === undefined ? [] : [{ i, j, order }];
    }),
  );
  const keeps = (points: Point[], margin: number) =>
    orders.every(({ i, j, order }) => {
      const ratio = sideLength(points, i) / sideLength(points, j);
      if (order === 0) return Math.abs(ratio - 1) < 0.008;
      return order === 1 ? ratio > margin : 1 / ratio > margin;
    });
  const plain = trapezoid(top, height, 0);
  const exact = toScale(figure);
  if (exact && keeps(exact, 1.001)) return exact;
  if (keeps(plain, 1.001)) return plain;

  let best = plain;
  let least = Infinity;
  // The parallel sides stay within the ratio a rectangle's sides do.
  for (const t of steps(-24, 24, 1).map((n) => 3 ** (n / 24))) {
    for (const h of steps(0.2, 2, 0.025)) {
      for (const lean of steps(-1.5, 1.5, 0.05)) {
        const far = (t - top) ** 2 + (h - height) ** 2 + lean ** 2;
        if (far >= least) continue;
        const points = trapezoid(t, h, lean);
        if (keeps(points, 1.03)) {
          best = points;
          least = far;
        }
      }
    }
  }
  return best;
}

// A slanted shape drawn as high as its height says, on a base of 1; null when no height or base
// is known, or the height cannot fit the slanted side.
function standing(
  figure: Figure,
  measured: number | undefined,
  slant: number | undefined,
  height: number | undefined,
): Point[] | null {
  const base = measured ?? slant;
  if (base === undefined || height === undefined) return null;
  if (slant !== undefined && height > slant) return null;
  const rise = Math.min(2, Math.max(0.15, height / base));
  const angle = ((figure.angle ?? 65) * Math.PI) / 180;
  const run =
    slant === undefined
      ? rise / Math.tan(angle)
      : Math.sqrt(Math.max(0, (slant / base) ** 2 - rise * rise));
  return [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1 + run, y: rise },
    { x: run, y: rise },
  ];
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

// Whether a diagonal says a length, or the labels put the two in order.
function hasDiagonals(figure: Figure) {
  const [first, second] = sizesOf([0, 1].map((i) => figure.diagonals?.[i]));
  return (
    compareSizes(first, second) !== undefined ||
    drawnLengths(figure.diagonals ?? []).some((d) => d !== undefined)
  );
}

const isDiamond = (figure: Figure) =>
  figure.shape === "kite" || (figure.shape === "rhombus" && hasDiagonals(figure));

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
    // From corner D to the base AB, at a right angle to it.
    const along = unit(sub(points[1], points[0]));
    const to = sub(points[3], points[0]);
    const foot = add(points[0], scale(along, to.x * along.x + to.y * along.y));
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
