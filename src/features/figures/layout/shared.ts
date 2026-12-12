// Helpers every layout uses. Shapes are worked out in maths coordinates (y up) and fitted into the
// drawing (y down) here.
import {
  FONT_SIZE,
  line,
  path,
  polylinePath,
  textNode,
  type Point,
  type SceneNode,
  type Stroke,
  type TextAnchor,
} from "../scene";

/** Every figure is drawn this wide; a renderer scales it to the space it has. */
export const WIDTH = 320;

/** About how wide a text is at the figure's font size. */
export const textWidth = (text: string, size = FONT_SIZE) => text.length * size * 0.58;

export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (a: Point, k: number): Point => ({ x: a.x * k, y: a.y * k });
export const mid = (a: Point, b: Point): Point => scale(add(a, b), 0.5);
export const unit = (a: Point): Point => {
  const length = Math.hypot(a.x, a.y);
  return length === 0 ? { x: 0, y: -1 } : { x: a.x / length, y: a.y / length };
};
export const centroid = (points: readonly Point[]): Point =>
  scale(points.reduce(add, { x: 0, y: 0 }), 1 / points.length);
/** The direction of a vector in degrees, anticlockwise on screen. */
export const bearing = (a: Point) => (Math.atan2(-a.y, a.x) * 180) / Math.PI;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The height of the drawing area a shape needs at `width`, no more than `most`. */
export function heightFor(points: readonly Point[], width: number, most: number) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const spanX = Math.max(...xs) - Math.min(...xs) || 1;
  const spanY = Math.max(...ys) - Math.min(...ys);
  return Math.round(Math.min(most, Math.max(60, (spanY / spanX) * width)));
}

/**
 * Maps maths coordinates into the box: one scale for both axes, centred, y turned over.
 */
export function fit(points: readonly Point[], box: Box): (p: Point) => Point {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys);
  const spanX = Math.max(...xs) - minX;
  const spanY = maxY - Math.min(...ys);
  const k = Math.min(box.width / (spanX || 1), box.height / (spanY || 1));
  const left = box.left + (box.width - spanX * k) / 2;
  const top = box.top + (box.height - spanY * k) / 2;
  return (p) => ({ x: left + (p.x - minX) * k, y: top + (maxY - p.y) * k });
}

/** A text pushed `gap` away from a point in a direction, anchored so it grows away from it. */
export function labelToward(
  at: Point,
  direction: Point,
  text: string,
  gap = 9,
  size = FONT_SIZE,
): SceneNode {
  const d = unit(direction);
  const anchor: TextAnchor = d.x > 0.4 ? "start" : d.x < -0.4 ? "end" : "middle";
  const half = textWidth(text, size) / 2;
  let x = at.x + d.x * gap;
  // Keep the text inside the drawing.
  const low = anchor === "start" ? 2 : anchor === "end" ? half * 2 + 2 : half + 2;
  const high =
    anchor === "end"
      ? WIDTH - 2
      : anchor === "start"
        ? WIDTH - 2 - half * 2
        : WIDTH - 2 - half;
  x = Math.max(low, Math.min(high, x));
  const y = at.y + d.y * gap + size * 0.35 + d.y * size * 0.3;
  return textNode({ x, y }, text, anchor, size);
}

/** The small square that marks a right angle at `corner`, between the directions to two points. */
export function rightAngleMark(corner: Point, a: Point, b: Point, size = 10): SceneNode {
  const u = scale(unit(sub(a, corner)), size);
  const v = scale(unit(sub(b, corner)), size);
  return path(polylinePath([add(corner, u), add(add(corner, u), v), add(corner, v)]), {
    strokeWidth: 1,
  });
}

/** An arrow head at `tip`, pointing along `direction`. */
export function arrowHead(tip: Point, direction: Point, size = 6): SceneNode {
  const d = unit(direction);
  const back = sub(tip, scale(d, size));
  const across = scale({ x: -d.y, y: d.x }, size * 0.55);
  return path(polylinePath([add(back, across), tip, sub(back, across)]), {
    strokeWidth: 1.2,
  });
}

export const dashed: Stroke = { dash: [4, 3], strokeWidth: 1 };

export function dashedLine(a: Point, b: Point): SceneNode {
  return line(a, b, dashed);
}

/** 1, 2 or 5 times a power of ten: the smallest that cuts `span` into at most `steps`. */
export function niceStep(span: number, steps: number): number {
  const raw = span / steps;
  const power = 10 ** Math.floor(Math.log10(raw));
  const factor = [1, 2, 5, 10].find((f) => f * power >= raw * (1 - 1e-9)) ?? 10;
  return factor * power;
}

/** The multiples of `step` from `low` to `high`. */
export function ticks(low: number, high: number, step: number): number[] {
  const first = Math.ceil(low / step - 1e-9);
  const last = Math.floor(high / step + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) =>
    Number(((first + i) * step).toPrecision(12)),
  );
}

/** A number as written in Indonesian, without thousands separators (they crowd an axis). */
export const formatNumber = (value: number) =>
  String(Number(value.toPrecision(12))).replace(".", ",");

/** A label inside the angle at `corner` between two points, `gap` from the corner. */
export function onBisector(
  corner: Point,
  a: Point,
  b: Point,
  text: string,
  gap = 34,
): SceneNode {
  const direction = unit(add(unit(sub(a, corner)), unit(sub(b, corner))));
  const at = add(corner, scale(direction, gap));
  return textNode({ x: at.x, y: at.y + FONT_SIZE * 0.35 }, text);
}
