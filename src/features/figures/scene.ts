// What a layout draws: the primitives react-pdf has (Svg, G, Path, Line, Rect, Circle, Text), so one
// scene renders the same on screen and on paper (ADR-0021 point 10). No markers, gradients, clip
// paths or rotated text: arcs and hatch marks are paths and lines. Coordinates have y downwards.

export interface Point {
  x: number;
  y: number;
}

// A colour role, not a colour: each renderer picks the colour.
export type Paint =
  "ink" | "muted" | "paper" | "none" | "tone1" | "tone2" | "tone3" | "tone4";

export interface Stroke {
  stroke?: Paint;
  strokeWidth?: number;
  // Dash and gap lengths.
  dash?: [number, number];
  fill?: Paint;
}

export type TextAnchor = "start" | "middle" | "end";

export type SceneNode =
  | ({ t: "path"; d: string } & Stroke)
  | ({ t: "line"; x1: number; y1: number; x2: number; y2: number } & Stroke)
  | ({ t: "rect"; x: number; y: number; width: number; height: number } & Stroke)
  | ({ t: "circle"; cx: number; cy: number; r: number } & Stroke)
  // y is the baseline. The text is plain: a renderer writes it as text, never as markup.
  | { t: "text"; x: number; y: number; text: string; size: number; anchor: TextAnchor }
  | { t: "g"; children: SceneNode[] };

export const SCENE_NODE_TYPES: ReadonlySet<SceneNode["t"]> = new Set([
  "path",
  "line",
  "rect",
  "circle",
  "text",
  "g",
]);

export interface FigureScene {
  width: number;
  height: number;
  nodes: SceneNode[];
}

export const FONT_SIZE = 13;

/** Two decimals are enough for a drawing and keep the SVG small. */
export const round = (value: number) => Math.round(value * 100) / 100;

const at = (p: Point) => `${String(round(p.x))} ${String(round(p.y))}`;

export function line(a: Point, b: Point, style: Stroke = {}): SceneNode {
  return {
    t: "line",
    x1: round(a.x),
    y1: round(a.y),
    x2: round(b.x),
    y2: round(b.y),
    stroke: "ink",
    strokeWidth: 1.5,
    ...style,
  };
}

export function path(d: string, style: Stroke = {}): SceneNode {
  return { t: "path", d, stroke: "ink", strokeWidth: 1.5, fill: "none", ...style };
}

export function dot(center: Point, r = 2.5, style: Stroke = {}): SceneNode {
  return {
    t: "circle",
    cx: round(center.x),
    cy: round(center.y),
    r: round(r),
    fill: "ink",
    stroke: "none",
    ...style,
  };
}

export function circleNode(center: Point, r: number, style: Stroke = {}): SceneNode {
  return dot(center, r, { fill: "none", stroke: "ink", strokeWidth: 1.5, ...style });
}

export function textNode(
  p: Point,
  text: string,
  anchor: TextAnchor = "middle",
  size = FONT_SIZE,
): SceneNode {
  return { t: "text", x: round(p.x), y: round(p.y), text, size, anchor };
}

export function polygonPath(points: readonly Point[]): string {
  return `M ${points.map(at).join(" L ")} Z`;
}

export function polylinePath(points: readonly Point[]): string {
  return `M ${points.map(at).join(" L ")}`;
}

/** The point at `deg` degrees (anticlockwise from the right, as in maths) on a circle. */
export function onCircle(center: Point, r: number, deg: number): Point {
  const rad = (deg * Math.PI) / 180;
  return { x: center.x + r * Math.cos(rad), y: center.y - r * Math.sin(rad) };
}

/** The arc from `from` to `to` degrees, anticlockwise. */
export function arcPath(center: Point, r: number, from: number, to: number): string {
  const sweep = (((to - from) % 360) + 360) % 360;
  const large = sweep > 180 ? 1 : 0;
  const radius = String(round(r));
  return `M ${at(onCircle(center, r, from))} A ${radius} ${radius} 0 ${String(large)} 0 ${at(onCircle(center, r, to))}`;
}

/** `count` short strokes across the middle of a side: the sign of equal lengths. */
export function tickMarks(a: Point, b: Point, count: number): SceneNode[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const along = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const across = { x: -along.y, y: along.x };
  return Array.from({ length: count }, (_, i) => {
    const shift = (i - (count - 1) / 2) * 5;
    const mid = {
      x: (a.x + b.x) / 2 + along.x * shift,
      y: (a.y + b.y) / 2 + along.y * shift,
    };
    return line(
      { x: mid.x - across.x * 5, y: mid.y - across.y * 5 },
      { x: mid.x + across.x * 5, y: mid.y + across.y * 5 },
    );
  });
}

function assertNode(node: SceneNode): void {
  if (!SCENE_NODE_TYPES.has(node.t)) {
    throw new Error(`Not a scene primitive: ${JSON.stringify(node)}`);
  }
  for (const value of Object.values(node)) {
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new Error("A scene number is not finite.");
    }
  }
  if (node.t === "path" && /NaN|Infinity/.test(node.d)) {
    throw new Error("A scene path is not finite.");
  }
  if (node.t === "g") node.children.forEach(assertNode);
}

/** Every node is one react-pdf can draw, with finite numbers. */
export function assertPdfSafe(scene: FigureScene): void {
  scene.nodes.forEach(assertNode);
}
