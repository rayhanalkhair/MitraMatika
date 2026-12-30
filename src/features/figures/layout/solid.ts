// Solids in oblique projection: the front face true, depth going up and to the right at half
// length. Hidden edges are dashed.
import {
  circleNode,
  dot,
  line,
  path,
  polygonPath,
  round,
  type FigureScene,
  type Point,
  type SceneNode,
  type Stroke,
} from "../scene";
import type { FigureOf, Measure } from "../spec";
import { inOrder, ratioBetween } from "./proportion";
import {
  add,
  dashed,
  dashedLine,
  fit,
  labelToward,
  mid,
  rightAngleMark,
  WIDTH,
} from "./shared";

type Figure = FigureOf<"solid">;

const HEIGHT = 250;
const BOX = { left: 58, top: 28, width: WIDTH - 116, height: HEIGHT - 60 };

const bounded = (ratio: number) => Math.min(2.5, Math.max(0.4, ratio));

/** Ratio of two measures, when they say how long they are. */
function ratio(a: Measure | undefined, b: Measure | undefined, fallback: number) {
  return bounded(ratioBetween(a, b, fallback));
}

// Where a unit of depth goes on the page.
const depth = (d: number): Point => ({ x: d * 0.45, y: d * 0.35 });

function label(at: Point, direction: Point, measure: Measure | undefined) {
  return measure?.label ? [labelToward(at, direction, measure.label, 7)] : [];
}

const edge = (a: Point, b: Point, hidden: boolean): SceneNode =>
  hidden ? dashedLine(a, b) : line(a, b);

function cuboid(figure: Figure): SceneNode[] {
  const cube = figure.shape === "cube";
  const [w, h, d] = cube
    ? [1, 1, 1]
    : inOrder(
        [figure.length, figure.height, figure.width],
        [
          ratio(figure.length, figure.height, 1.5),
          1,
          ratio(figure.width, figure.height, 0.8),
        ],
      );
  const front: Point[] = [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
  const model = [...front, ...front.map((p) => add(p, depth(d)))];
  const points = model.map(fit(model, BOX));
  const nodes: SceneNode[] = [];
  for (let i = 0; i < 4; i += 1) {
    const next = (i + 1) % 4;
    // Corner 4 (back, bottom left) is the one out of sight.
    nodes.push(edge(points[i], points[next], false));
    nodes.push(edge(points[i + 4], points[next + 4], i === 0 || i === 3));
    nodes.push(edge(points[i], points[i + 4], i === 0));
  }
  const bottom = mid(points[0], points[1]);
  const right = mid(points[1], points[5]);
  if (cube) {
    nodes.push(...label(bottom, { x: 0, y: 1 }, figure.side ?? figure.length));
  } else {
    nodes.push(
      ...label(bottom, { x: 0, y: 1 }, figure.length),
      ...label(right, { x: 0.8, y: 0.6 }, figure.width),
      ...label(mid(points[0], points[3]), { x: -1, y: 0 }, figure.height),
    );
  }
  return nodes;
}

// A triangular prism: the triangle in front (isosceles, `side` wide, `height` tall), `length` deep.
function prism(figure: Figure): SceneNode[] {
  const [side, h, d] = inOrder(
    [figure.side, figure.height, figure.length],
    [1, ratio(figure.height, figure.side, 0.85), ratio(figure.length, figure.side, 1.6)],
  );
  const front: Point[] = [
    { x: 0, y: 0 },
    { x: side, y: 0 },
    { x: side / 2, y: h },
  ];
  const back = front.map((p) => add(p, depth(d)));
  const foot = { x: side / 2, y: 0 };
  const model = [...front, ...back];
  const place = fit(model, BOX);
  const points = model.map(place);
  const nodes: SceneNode[] = [
    path(polygonPath(points.slice(0, 3))),
    edge(points[3], points[4], true),
    edge(points[4], points[5], false),
    edge(points[5], points[3], true),
    edge(points[0], points[3], true),
    edge(points[1], points[4], false),
    edge(points[2], points[5], false),
    ...label(mid(points[0], points[1]), { x: 0, y: 1 }, figure.side),
    ...label(mid(points[1], points[4]), { x: 0.8, y: 0.6 }, figure.length),
  ];
  if (figure.height) {
    const base = place(foot);
    nodes.push(
      dashedLine(base, points[2]),
      rightAngleMark(base, points[1], points[2], 7),
      // Left of the whole face: the triangle itself is too narrow for it.
      ...label(
        { x: points[0].x, y: mid(base, points[2]).y },
        { x: -1, y: 0 },
        figure.height,
      ),
    );
  }
  return nodes;
}

// A square pyramid: the base as a parallelogram, the top above its centre.
function pyramid(figure: Figure): SceneNode[] {
  const h = ratio(figure.height, figure.side, 1.1);
  const off = depth(1);
  const base: Point[] = [{ x: 0, y: 0 }, { x: 1, y: 0 }, add({ x: 1, y: 0 }, off), off];
  const centre = { x: (1 + off.x) / 2, y: off.y / 2 };
  const top = { x: centre.x, y: centre.y + h };
  const model = [...base, top, centre];
  const place = fit(model, BOX);
  const [a, b, c, d, t, o] = model.map(place);
  const front = mid(a, b);
  const nodes: SceneNode[] = [
    line(a, b),
    line(b, c),
    dashedLine(c, d),
    dashedLine(d, a),
    line(t, a),
    line(t, b),
    line(t, c),
    dashedLine(t, d),
    ...label(front, { x: 0, y: 1 }, figure.side),
  ];
  if (figure.height) {
    nodes.push(
      dashedLine(o, t),
      dot(o, 2),
      ...label(mid(o, t), { x: -1, y: 0 }, figure.height),
    );
  }
  if (figure.slant) {
    // From the top to the middle of the right edge of the base: clear of the height.
    const side = mid(b, c);
    nodes.push(
      dashedLine(t, side),
      ...label(mid(t, side), { x: 1, y: -0.2 }, figure.slant),
    );
  }
  return nodes;
}

/** Half an ellipse from its left end to its right: the lower half or the upper. */
function halfEllipse(
  c: Point,
  rx: number,
  ry: number,
  lower: boolean,
  style: Stroke = {},
): SceneNode {
  const d = `M ${String(round(c.x - rx))} ${String(round(c.y))} A ${String(round(rx))} ${String(round(ry))} 0 0 ${lower ? "0" : "1"} ${String(round(c.x + rx))} ${String(round(c.y))}`;
  return path(d, style);
}

// A radius from the centre to the right, or the whole width for a diameter.
function acrossCircle(figure: Figure, centre: Point, rx: number): SceneNode[] {
  if (figure.diameter) {
    const a = { x: centre.x - rx, y: centre.y };
    const b = { x: centre.x + rx, y: centre.y };
    return [dashedLine(a, b), ...label(centre, { x: 0, y: -1 }, figure.diameter)];
  }
  const end = { x: centre.x + rx, y: centre.y };
  return [
    dashedLine(centre, end),
    dot(centre, 2),
    ...label(mid(centre, end), { x: 0, y: -1 }, figure.radius),
  ];
}

function sizes(figure: Figure, fallback: number) {
  // The height against the radius, or else the diameter.
  const across = figure.radius ?? figure.diameter;
  const per = figure.radius ? 2 : 1;
  const aspect = bounded(ratioBetween(figure.height, across, fallback * per) / per);
  const ry = 0.28;
  // Half the width, in pixels, that keeps height and ellipses inside the box.
  const rx = Math.min(78, BOX.height / (2 * aspect + 2 * ry));
  return { rx, ry: rx * ry, tall: 2 * rx * aspect };
}

function cylinder(figure: Figure): SceneNode[] {
  const { rx, ry, tall } = sizes(figure, 0.8);
  const x = WIDTH / 2;
  const top = { x, y: (HEIGHT - tall) / 2 };
  const bottom = { x, y: top.y + tall };
  return [
    halfEllipse(top, rx, ry, false),
    halfEllipse(top, rx, ry, true),
    halfEllipse(bottom, rx, ry, true),
    halfEllipse(bottom, rx, ry, false, dashed),
    line({ x: x - rx, y: top.y }, { x: x - rx, y: bottom.y }),
    line({ x: x + rx, y: top.y }, { x: x + rx, y: bottom.y }),
    ...acrossCircle(figure, top, rx),
    ...label({ x: x + rx, y: (top.y + bottom.y) / 2 }, { x: 1, y: 0 }, figure.height),
    ...label({ x: x - rx, y: (top.y + bottom.y) / 2 }, { x: -1, y: 0 }, figure.slant),
  ];
}

function cone(figure: Figure): SceneNode[] {
  const { rx, ry, tall } = sizes(figure, 0.8);
  const x = WIDTH / 2;
  const apex = { x, y: (HEIGHT - tall) / 2 };
  const base = { x, y: apex.y + tall };
  const left = { x: x - rx, y: base.y };
  const right = { x: x + rx, y: base.y };
  const nodes: SceneNode[] = [
    halfEllipse(base, rx, ry, true),
    halfEllipse(base, rx, ry, false, dashed),
    line(apex, left),
    line(apex, right),
    ...acrossCircle(figure, base, rx),
    ...label(mid(apex, right), { x: 1, y: -0.2 }, figure.slant),
  ];
  if (figure.height) {
    nodes.push(
      dashedLine(base, apex),
      ...label(mid(base, apex), { x: -1, y: 0 }, figure.height),
    );
  }
  return nodes;
}

function sphere(figure: Figure): SceneNode[] {
  const centre = { x: WIDTH / 2, y: HEIGHT / 2 };
  const r = 88;
  return [
    circleNode(centre, r),
    halfEllipse(centre, r, r * 0.28, true, { strokeWidth: 1 }),
    halfEllipse(centre, r, r * 0.28, false, dashed),
    ...acrossCircle(figure, centre, r),
  ];
}

export function layoutSolid(figure: Figure): FigureScene {
  const draw = {
    cube: cuboid,
    cuboid,
    prism,
    pyramid,
    cylinder,
    cone,
    sphere,
  }[figure.shape];
  return { width: WIDTH, height: HEIGHT, nodes: draw(figure) };
}
