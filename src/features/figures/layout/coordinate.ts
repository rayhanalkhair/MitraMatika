// The coordinate plane. Everything is clipped by arithmetic: react-pdf has no clip paths.
import {
  dot,
  line,
  path,
  polygonPath,
  polylinePath,
  textNode,
  type FigureScene,
  type Point,
  type SceneNode,
} from "../scene";
import type { FigureOf } from "../spec";
import {
  arrowHead,
  formatNumber,
  labelToward,
  mid,
  niceStep,
  textWidth,
  ticks,
  WIDTH,
} from "./shared";

type Figure = FigureOf<"coordinate">;

const MARGIN = 22;
const SIZE = WIDTH - MARGIN * 2;
const SAMPLES = 80;

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** The part of the segment inside the window, or null (Liang-Barsky). */
function clip(
  a: Point,
  b: Point,
  [x0, x1]: readonly [number, number],
  [y0, y1]: readonly [number, number],
): [Point, Point] | null {
  const d = { x: b.x - a.x, y: b.y - a.y };
  let start = 0;
  let end = 1;
  const edges: [number, number][] = [
    [-d.x, a.x - x0],
    [d.x, x1 - a.x],
    [-d.y, a.y - y0],
    [d.y, y1 - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const at = q / p;
    if (p < 0) start = Math.max(start, at);
    else end = Math.min(end, at);
  }
  if (start > end) return null;
  const point = (t: number) => ({ x: a.x + d.x * t, y: a.y + d.y * t });
  return [point(start), point(end)];
}

export function layoutCoordinate(figure: Figure): FigureScene {
  const [x0, x1] = figure.x;
  const [y0, y1] = figure.y;
  const spanX = x1 - x0;
  const spanY = y1 - y0;
  const stepX = niceStep(spanX, 12);
  const stepY = niceStep(spanY, 12);
  const widest = (values: number[]) =>
    Math.max(0, ...values.map((v) => textWidth(formatNumber(v), 10)));
  // Room on the left for the numbers of the y axis, however long they are.
  const gutter = Math.max(MARGIN, widest(ticks(y0, y1, stepY)) + 8);
  const room = WIDTH - gutter - MARGIN;
  // One scale for both axes while the ranges are alike, so slopes and shapes look true.
  const alike = spanX / spanY <= 2 && spanY / spanX <= 2;
  const kx = alike ? Math.min(room, SIZE) / Math.max(spanX, spanY) : room / spanX;
  const ky = alike ? kx : SIZE / spanY;
  const width = spanX * kx + gutter + MARGIN;
  const height = spanY * ky + MARGIN * 2;
  const left = (WIDTH - width) / 2 + gutter;
  const place = (p: Point): Point => ({
    x: left + (p.x - x0) * kx,
    y: MARGIN + (y1 - p.y) * ky,
  });
  // Numbers along the bottom that would run into each other are written on every other tick.
  const every = Math.max(1, Math.ceil((widest(ticks(x0, x1, stepX)) + 6) / (stepX * kx)));

  const nodes: SceneNode[] = [];
  if (figure.shaded) {
    const corners = figure.shaded.map((p) =>
      place({ x: clamp(p.x, x0, x1), y: clamp(p.y, y0, y1) }),
    );
    nodes.push(path(polygonPath(corners), { fill: "tone1", strokeWidth: 1.2 }));
  }

  // The axes run through zero, or along the edge when zero is outside.
  const axisX = clamp(0, x0, x1);
  const axisY = clamp(0, y0, y1);
  const grid = { stroke: "muted", strokeWidth: 0.5 } as const;
  for (const x of ticks(x0, x1, stepX)) {
    nodes.push(line(place({ x, y: y0 }), place({ x, y: y1 }), grid));
    if (x !== axisX && Math.round(x / stepX) % every === 0) {
      const at = place({ x, y: axisY });
      nodes.push(textNode({ x: at.x, y: at.y + 12 }, formatNumber(x), "middle", 10));
    }
  }
  for (const y of ticks(y0, y1, stepY)) {
    nodes.push(line(place({ x: x0, y }), place({ x: x1, y }), grid));
    if (y !== axisY) {
      const at = place({ x: axisX, y });
      nodes.push(textNode({ x: at.x - 4, y: at.y + 3.5 }, formatNumber(y), "end", 10));
    }
  }
  const origin = place({ x: axisX, y: axisY });
  nodes.push(
    textNode({ x: origin.x - 4, y: origin.y + 12 }, formatNumber(axisX), "end", 10),
  );
  const east = place({ x: x1, y: axisY });
  const north = place({ x: axisX, y: y1 });
  nodes.push(
    line(place({ x: x0, y: axisY }), east),
    arrowHead(east, { x: 1, y: 0 }),
    line(place({ x: axisX, y: y0 }), north),
    arrowHead(north, { x: 0, y: -1 }),
    textNode({ x: east.x + 4, y: east.y - 6 }, "x", "middle"),
    textNode({ x: north.x + 9, y: north.y - 4 }, "y", "middle"),
  );

  for (const f of figure.functions ?? []) {
    const valueAt =
      f.type === "linear"
        ? (x: number) => f.m * x + f.c
        : (x: number) => f.a * x * x + f.b * x + f.c;
    const samples = Array.from({ length: SAMPLES + 1 }, (_, i) => {
      const x = x0 + (spanX * i) / SAMPLES;
      return { x, y: valueAt(x) };
    });
    // The curve in runs: it leaves the window and may come back.
    const runs: Point[][] = [];
    let run: Point[] = [];
    for (let i = 0; i < SAMPLES; i += 1) {
      const piece = clip(samples[i], samples[i + 1], figure.x, figure.y);
      if (!piece) continue;
      const [a, b] = piece;
      const last = run.at(-1);
      if (!last || Math.hypot(last.x - a.x, last.y - a.y) > 1e-6) {
        run = [a];
        runs.push(run);
      }
      run.push(b);
    }
    for (const points of runs) {
      // A straight line needs only its two ends.
      const drawn = f.type === "linear" ? [points[0], points[points.length - 1]] : points;
      nodes.push(path(polylinePath(drawn.map(place)), { strokeWidth: 2 }));
    }
    const end = runs.at(-1)?.at(-1);
    if (f.label && end) {
      nodes.push(labelToward(place(end), { x: -1, y: 0.4 }, f.label, 6, 11));
    }
  }

  for (const segment of figure.segments ?? []) {
    const piece = clip(segment.from, segment.to, figure.x, figure.y);
    if (!piece) continue;
    const [a, b] = piece.map(place);
    nodes.push(line(a, b, { strokeWidth: 2 }));
    if (segment.label) {
      nodes.push(labelToward(mid(a, b), { x: 1, y: -1 }, segment.label, 6, 11));
    }
  }

  for (const point of figure.points ?? []) {
    if (point.x < x0 || point.x > x1 || point.y < y0 || point.y > y1) continue;
    const at = place(point);
    nodes.push(dot(at, 3.5));
    if (point.label) {
      nodes.push(labelToward(at, { x: 0.8, y: -0.8 }, point.label, 8, 12));
    }
  }
  return { width: WIDTH, height: Math.max(height, 90), nodes };
}
