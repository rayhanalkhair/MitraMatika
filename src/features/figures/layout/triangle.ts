import {
  arcPath,
  path,
  polygonPath,
  tickMarks,
  type FigureScene,
  type Point,
  type SceneNode,
} from "../scene";
import { degreesOf, lengthOf, type FigureOf } from "../spec";
import { compareSizes, drawnLengths, sizesOf, type Size } from "./proportion";
import {
  bearing,
  centroid,
  fit,
  heightFor,
  labelToward,
  mid,
  onBisector,
  rightAngleMark,
  sub,
  WIDTH,
} from "./shared";

type Triple = [number | undefined, number | undefined, number | undefined];

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (radians: number) => (radians * 180) / Math.PI;

/** The angles from three sides (side i runs from point i), or null when they make no triangle. */
function anglesOfSides([ab, bc, ca]: [number, number, number]): number[] | null {
  if (ab + bc <= ca || bc + ca <= ab || ca + ab <= bc) return null;
  const at = (x: number, y: number, opposite: number) =>
    deg(Math.acos((x * x + y * y - opposite * opposite) / (2 * x * y)));
  return [at(ab, ca, bc), at(ab, bc, ca), at(bc, ca, ab)];
}

// A shape to draw when the numbers do not fix one.
function defaultAngles(right: number, equal: readonly number[]): number[] {
  if (right >= 0) {
    // The two legs marked equal.
    if (equal.includes(right) && equal.includes((right + 2) % 3)) {
      return [0, 1, 2].map((i) => (i === right ? 90 : 45));
    }
    return [0, 1, 2].map((i) => (i === right ? 90 : i === (right + 1) % 3 ? 37 : 53));
  }
  if (equal.length === 3) return [60, 60, 60];
  if (equal.length === 2) {
    // The two equal sides meet at one point; the other two angles match.
    const apex = [0, 1, 2].find((i) => equal.includes(i) && equal.includes((i + 2) % 3));
    return [0, 1, 2].map((i) => (i === apex ? 44 : 68));
  }
  return [62, 48, 70];
}

// The three angles of the drawing, from whatever fixes them: three sides, two angles, or two sides
// and the angle between.
function solveAngles(
  sides: Triple,
  angles: Triple,
  right: number,
  equal: readonly number[],
): number[] {
  const [ab, bc, ca] = sides;
  if (ab !== undefined && bc !== undefined && ca !== undefined) {
    return anglesOfSides([ab, bc, ca]) ?? defaultAngles(right, equal);
  }
  const known: Triple = [...angles];
  if (right >= 0) known[right] = 90;
  const missing = known.filter((a) => a === undefined).length;
  const sum = known.reduce<number>((total, a) => total + (a ?? 0), 0);
  if (missing === 0) return known as number[];
  if (missing === 1 && sum < 180) return known.map((a) => a ?? 180 - sum);

  // Two sides and no angle: an angle between them is chosen, so they keep their ratio.
  if (!known.some((a) => a !== undefined) && sides.filter(Boolean).length === 2) {
    const v = [0, 1, 2].findIndex((i) => sides[i] && sides[(i + 2) % 3]);
    known[v] = sides[v] === sides[(v + 2) % 3] ? 44 : 70;
  }

  for (let v = 0; v < 3; v += 1) {
    const next = sides[v];
    const previous = sides[(v + 2) % 3];
    const between = known[v];
    if (between !== undefined && next !== undefined && previous !== undefined) {
      const opposite = Math.sqrt(
        next * next + previous * previous - 2 * next * previous * Math.cos(rad(between)),
      );
      const full: [number, number, number] = [0, 0, 0];
      full[v] = next;
      full[(v + 2) % 3] = previous;
      full[(v + 1) % 3] = opposite;
      return anglesOfSides(full) ?? defaultAngles(right, equal);
    }
  }
  // A right angle with one leg and the longest side.
  if (right >= 0) {
    const hypotenuse = sides[(right + 1) % 3];
    const legs = [sides[right], sides[(right + 2) % 3]];
    const leg = legs.find((l) => l !== undefined);
    if (hypotenuse !== undefined && leg !== undefined && hypotenuse > leg) {
      const full: [number, number, number] = [0, 0, 0];
      const other = Math.sqrt(hypotenuse ** 2 - leg ** 2);
      full[right] = legs[0] ?? other;
      full[(right + 2) % 3] = legs[1] ?? other;
      full[(right + 1) % 3] = hypotenuse;
      return anglesOfSides(full) ?? defaultAngles(right, equal);
    }
  }
  return loneAngle(known, equal) ?? defaultAngles(right, equal);
}

// One angle and no lengths: the others share what is left, alike when two sides are equal.
function loneAngle(known: Triple, equal: readonly number[]): number[] | null {
  const at = known.findIndex((a) => a !== undefined);
  const given = known[at];
  if (given === undefined || given >= 180) return null;
  const rest = 180 - given;
  // Where the two equal sides meet.
  const apex = [0, 1, 2].find((i) => equal.includes(i) && equal.includes((i + 2) % 3));
  return [0, 1, 2].map((i) => {
    if (i === at) return given;
    if (equal.length === 2 && apex !== undefined) {
      if (at === apex) return rest / 2;
      if (given < 90) return i === apex ? 180 - 2 * given : given;
    }
    return rest * (i === (at + 1) % 3 ? 0.55 : 0.45);
  });
}

// Sides i and j that the labels put in order.
type Order = [i: number, j: number, order: -1 | 0 | 1];

function ordersOf(sizes: (Size | undefined)[]): Order[] {
  return [
    [0, 1],
    [1, 2],
    [2, 0],
  ].flatMap(([i, j]): Order[] => {
    const order = compareSizes(sizes[i], sizes[j]);
    return order === undefined ? [] : [[i, j, order]];
  });
}

// Whether a drawing with these angles keeps the order, a longer side at least `margin` times as long.
function keeps(angles: readonly number[], orders: readonly Order[], margin: number) {
  // Side i is opposite the angle at point i + 2.
  const side = (i: number) => Math.sin(rad(angles[(i + 2) % 3]));
  return orders.every(([i, j, order]) => {
    const ratio = side(i) / side(j);
    if (order === 0) return Math.abs(ratio - 1) < 0.005;
    return order === 1 ? ratio > margin : 1 / ratio > margin;
  });
}

const readable = (angles: readonly number[]) =>
  angles.every((a) => Number.isFinite(a) && a >= 12 - 1e-9);

/** The readable shape closest to `target` that keeps the order, in whole degrees. */
function nearestShape(
  target: readonly number[],
  orders: readonly Order[],
  right: number,
): number[] | null {
  let best: number[] | null = null;
  let least = Infinity;
  for (let a = 12; a <= 156; a += 1) {
    for (let b = 12; a + b <= 168; b += 1) {
      const angles = [a, b, 180 - a - b];
      if (right >= 0 && angles[right] !== 90) continue;
      const far = angles.reduce((sum, x, i) => sum + (x - target[i]) ** 2, 0);
      if (far < least && keeps(angles, orders, 1.15)) {
        best = angles;
        least = far;
      }
    }
  }
  return best;
}

export function layoutTriangle(figure: FigureOf<"triangle">): FigureScene {
  const sideSpec = [0, 1, 2].map((i) => figure.sides?.[i]);
  const angleSpec = [0, 1, 2].map((i) => figure.angles?.[i]);
  const right = figure.rightAngleAt ? figure.points.indexOf(figure.rightAngleAt) : -1;
  const equal = [...new Set(figure.equalSides ?? [])];
  // A side marked equal with no size of its own has its partner's.
  const says = (i: number) =>
    sizesOf([sideSpec[i]])[0] !== undefined || lengthOf(sideSpec[i]) !== undefined;
  const sides = sideSpec.map((side, i) => {
    const partner = equal.includes(i) ? equal.find(says) : undefined;
    return partner === undefined || says(i) ? side : sideSpec[partner];
  });
  const sizes = sizesOf(sides);
  const marked = equal.flatMap((i, at) =>
    equal.slice(at + 1).map((j): Order => [i, j, 0]),
  );
  // Labels that differ on sides marked equal cannot both be drawn: the shape is left plain.
  const contradicted = marked.some(([i, j]) => compareSizes(sizes[i], sizes[j]));
  let angles = solveAngles(
    drawnLengths(sides) as Triple,
    angleSpec.map(degreesOf) as Triple,
    right,
    equal,
  );
  const orders = [...ordersOf(sizes), ...marked];
  const square = right < 0 || Math.abs(angles[right] - 90) < 0.5;
  // A sliver cannot be labelled, a side labelled longer is not drawn shorter, and the marks hold.
  if (contradicted) {
    angles = defaultAngles(right, equal);
  } else if (!square || !readable(angles) || !keeps(angles, orders, 1.001)) {
    const near = orders.length > 0 ? nearestShape(angles, orders, right) : null;
    angles = near ?? defaultAngles(right, equal);
  }

  const [a, b, c] = angles;
  const ca = Math.sin(rad(b)) / Math.sin(rad(c));
  const model: Point[] = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: ca * Math.cos(rad(a)), y: ca * Math.sin(rad(a)) },
  ];
  const room = WIDTH - 112;
  const inner = heightFor(model, room, 172);
  const height = inner + 68;
  const place = fit(model, { left: 56, top: 34, width: room, height: inner });
  const points = model.map(place);
  const centre = centroid(points);

  const nodes: SceneNode[] = [path(polygonPath(points))];
  points.forEach((point, i) => {
    const next = points[(i + 1) % 3];
    const previous = points[(i + 2) % 3];
    nodes.push(labelToward(point, sub(point, centre), figure.points[i]));

    const side = sideSpec[i];
    if (side?.label) {
      const middle = mid(point, next);
      nodes.push(labelToward(middle, sub(middle, centre), side.label));
    }
    if (equal.includes(i)) nodes.push(...tickMarks(point, next, 1));

    const mark = angleSpec[i];
    if (i === right) {
      nodes.push(rightAngleMark(point, next, previous));
      if (mark?.label) nodes.push(onBisector(point, next, previous, mark.label));
    } else if (mark?.label) {
      const first = bearing(sub(next, point));
      const second = bearing(sub(previous, point));
      const anticlockwise = (((second - first) % 360) + 360) % 360 <= 180;
      nodes.push(
        path(
          anticlockwise
            ? arcPath(point, 18, first, second)
            : arcPath(point, 18, second, first),
          { strokeWidth: 1 },
        ),
        onBisector(point, next, previous, mark.label),
      );
    }
  });
  return { width: WIDTH, height, nodes };
}
