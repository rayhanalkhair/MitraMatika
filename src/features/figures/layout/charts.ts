// Bar, pie and line charts. They print in one colour, so series are told apart by shade, dash and
// marker, and every value an exam question may ask about is written out.
import {
  arcPath,
  dot,
  line,
  onCircle,
  path,
  polylinePath,
  round,
  textNode,
  type FigureScene,
  type Paint,
  type Point,
  type SceneNode,
  type Stroke,
} from "../scene";
import type { FigureOf } from "../spec";
import { formatNumber, labelToward, niceStep, textWidth, ticks, WIDTH } from "./shared";

const SERIES_FILL: Paint[] = ["tone3", "paper", "tone1"];
const PLOT_HEIGHT = 170;

interface Series {
  name?: string;
  values: number[];
}

/** One row per series: its sign and its name. Returns the height used. */
function legend(
  series: Series[],
  sign: (index: number, x: number, y: number) => SceneNode[],
  nodes: SceneNode[],
): number {
  if (series.length < 2) return 0;
  series.forEach((s, i) => {
    const y = 12 + i * 16;
    nodes.push(...sign(i, 14, y - 4));
    nodes.push(textNode({ x: 36, y }, s.name ?? `Data ${String(i + 1)}`, "start", 11));
  });
  return series.length * 16 + 8;
}

/** A value axis from 0 to a round number at or above the largest value. */
function scaleOf(series: Series[]) {
  const largest = Math.max(1e-9, ...series.flatMap((s) => s.values));
  const step = niceStep(largest, 5);
  const top = Math.ceil(largest / step - 1e-9) * step;
  return { top, marks: ticks(0, top, step) };
}

// Category names under an axis: on one line, or on two alternating ones when they would touch.
// Null when even two lines are not enough.
function rowsFor(names: string[], slot: number): number | null {
  const widest = Math.max(...names.map((n) => textWidth(n, 11)));
  if (widest <= slot - 4) return 1;
  return widest <= slot * 2 - 6 ? 2 : null;
}

const barStyle = (i: number): Stroke => ({
  fill: SERIES_FILL[i],
  stroke: "ink",
  strokeWidth: 1,
});

function verticalBars(figure: FigureOf<"bar_chart">, rows: number): FigureScene {
  const { categories, series } = figure;
  const nodes: SceneNode[] = [];
  const legendHeight = legend(
    series,
    (i, x, y) => [rect(x, y - 5, 16, 10, barStyle(i))],
    nodes,
  );
  const axisTitle = figure.yLabel ? 16 : 0;
  const top = legendHeight + axisTitle + 16;
  const bottom = top + PLOT_HEIGHT;
  const left = 40;
  const slot = (WIDTH - left - 6) / categories.length;
  const bar = Math.min(34, (slot * 0.76) / series.length);
  const { top: max, marks } = scaleOf(series);
  const y = (value: number) => bottom - (value / max) * PLOT_HEIGHT;

  if (figure.yLabel) {
    nodes.push(textNode({ x: 4, y: legendHeight + 12 }, figure.yLabel, "start", 11));
  }
  for (const mark of marks) {
    nodes.push(
      line(
        { x: left, y: y(mark) },
        { x: WIDTH - 6, y: y(mark) },
        { stroke: "muted", strokeWidth: 0.5 },
      ),
      textNode({ x: left - 5, y: y(mark) + 3.5 }, formatNumber(mark), "end", 10),
    );
  }
  categories.forEach((category, c) => {
    const centre = left + slot * (c + 0.5);
    series.forEach((s, i) => {
      const x = centre - (series.length * bar) / 2 + i * bar;
      const value = s.values[c];
      nodes.push(rect(x, y(value), bar - 1, bottom - y(value), barStyle(i)));
      nodes.push(
        textNode(
          { x: x + (bar - 1) / 2, y: y(value) - 3 },
          formatNumber(value),
          "middle",
          10,
        ),
      );
    });
    nodes.push(
      textNode({ x: centre, y: bottom + 14 + (c % rows) * 13 }, category, "middle", 11),
    );
  });
  nodes.push(
    line({ x: left, y: bottom }, { x: WIDTH - 6, y: bottom }),
    line({ x: left, y: top - 6 }, { x: left, y: bottom }),
  );
  let height = bottom + 8 + rows * 13;
  if (figure.xLabel) {
    nodes.push(
      textNode({ x: (left + WIDTH) / 2, y: height + 8 }, figure.xLabel, "middle", 11),
    );
    height += 14;
  }
  return { width: WIDTH, height: round(height), nodes };
}

function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  style: Stroke,
): SceneNode {
  return {
    t: "rect",
    x: round(x),
    y: round(y),
    width: round(width),
    height: round(height),
    ...style,
  };
}

// Bars lying down: for long names or many bars. A name sits above its bars.
function horizontalBars(figure: FigureOf<"bar_chart">): FigureScene {
  const { categories, series } = figure;
  const nodes: SceneNode[] = [];
  const legendHeight = legend(
    series,
    (i, x, y) => [rect(x, y - 5, 16, 10, barStyle(i))],
    nodes,
  );
  let y = legendHeight + 6;
  if (figure.yLabel) {
    nodes.push(textNode({ x: 4, y: y + 8 }, figure.yLabel, "start", 11));
    y += 16;
  }
  const largest = Math.max(1e-9, ...series.flatMap((s) => s.values));
  const widest = Math.max(
    ...series.flatMap((s) => s.values.map((v) => textWidth(formatNumber(v), 11))),
  );
  const full = WIDTH - 12 - widest - 10;
  categories.forEach((category, c) => {
    nodes.push(textNode({ x: 6, y: y + 11 }, category, "start", 11));
    y += 16;
    series.forEach((s, i) => {
      const width = (s.values[c] / largest) * full;
      nodes.push(rect(6, y, width, 13, barStyle(i)));
      nodes.push(
        textNode({ x: 6 + width + 4, y: y + 10 }, formatNumber(s.values[c]), "start", 11),
      );
      y += 14;
    });
    y += 4;
  });
  return { width: WIDTH, height: round(y + 4), nodes };
}

export function layoutBarChart(figure: FigureOf<"bar_chart">): FigureScene {
  const slot = (WIDTH - 46) / figure.categories.length;
  const bar = (slot * 0.76) / figure.series.length;
  const digits = Math.max(
    ...figure.series.flatMap((s) => s.values.map((v) => textWidth(formatNumber(v), 10))),
  );
  const rows = rowsFor(figure.categories, slot);
  return rows !== null && digits <= bar + 2
    ? verticalBars(figure, rows)
    : horizontalBars(figure);
}

const MARKERS: Stroke[] = [{}, { fill: "paper", stroke: "ink", strokeWidth: 1.5 }];
const LINES: Stroke[] = [{ strokeWidth: 2 }, { strokeWidth: 2, dash: [6, 4] }];

export function layoutLineChart(figure: FigureOf<"line_chart">): FigureScene {
  const { xs, series } = figure;
  const nodes: SceneNode[] = [];
  const legendHeight = legend(
    series,
    (i, x, y) => [
      line({ x: x - 4, y }, { x: x + 18, y }, LINES[i]),
      dot({ x: x + 7, y }, 3, MARKERS[i]),
    ],
    nodes,
  );
  const axisTitle = figure.yLabel ? 16 : 0;
  const top = legendHeight + axisTitle + 18;
  const bottom = top + PLOT_HEIGHT;
  const left = 40;
  const slot = (WIDTH - left - 10) / xs.length;
  const x = (i: number) => left + slot * (i + 0.5);
  const { top: max, marks } = scaleOf(series);
  const y = (value: number) => bottom - (value / max) * PLOT_HEIGHT;

  if (figure.yLabel) {
    nodes.push(textNode({ x: 4, y: legendHeight + 12 }, figure.yLabel, "start", 11));
  }
  for (const mark of marks) {
    nodes.push(
      line(
        { x: left, y: y(mark) },
        { x: WIDTH - 6, y: y(mark) },
        { stroke: "muted", strokeWidth: 0.5 },
      ),
      textNode({ x: left - 5, y: y(mark) + 3.5 }, formatNumber(mark), "end", 10),
    );
  }
  series.forEach((s, i) => {
    const points = s.values.map((v, c) => ({ x: x(c), y: y(v) }));
    nodes.push(path(polylinePath(points), LINES[i]));
    points.forEach((point, c) => {
      nodes.push(dot(point, 3, MARKERS[i]));
      // With two series the higher value is written above its point and the lower one below.
      const other = series.length === 2 ? series[1 - i].values[c] : undefined;
      const below =
        other !== undefined &&
        (s.values[c] < other || (s.values[c] === other && i === 1));
      nodes.push(
        textNode(
          { x: point.x, y: point.y + (below ? 15 : -7) },
          formatNumber(s.values[c]),
          "middle",
          10,
        ),
      );
    });
  });
  const rows = rowsFor(xs, slot) ?? 3;
  xs.forEach((name, i) => {
    nodes.push(
      textNode({ x: x(i), y: bottom + 18 + (i % rows) * 13 }, name, "middle", 10),
    );
  });
  nodes.push(
    line({ x: left, y: bottom }, { x: WIDTH - 6, y: bottom }),
    line({ x: left, y: top - 8 }, { x: left, y: bottom }),
  );
  let height = bottom + 14 + rows * 13;
  if (figure.xLabel) {
    nodes.push(
      textNode({ x: (left + WIDTH) / 2, y: height + 8 }, figure.xLabel, "middle", 11),
    );
    height += 14;
  }
  return { width: WIDTH, height: round(height), nodes };
}

const SLICE_FILL: Paint[] = ["tone1", "paper", "tone2", "tone4"];
const PIE_CENTRE_Y = 104;
const PIE_RADIUS = 76;

// Each slice carries a number; the list under the pie says what each number is. Names beside a pie
// this narrow would be cut off.
export function layoutPieChart(figure: FigureOf<"pie_chart">): FigureScene {
  const centre: Point = { x: WIDTH / 2, y: PIE_CENTRE_Y };
  const sum = figure.slices.reduce((total, s) => total + s.value, 0);
  const nodes: SceneNode[] = [];
  let start = 90;
  figure.slices.forEach((slice, i) => {
    const sweep = (slice.value / sum) * 360;
    if (sweep <= 0) return;
    // Clockwise from the top.
    const from = start - sweep;
    const fill = SLICE_FILL[i % SLICE_FILL.length];
    const a = onCircle(centre, PIE_RADIUS, from);
    const arc = arcPath(
      centre,
      PIE_RADIUS,
      from,
      Math.max(from + 0.1, start - 0.001),
    ).replace(/^M [^A]*A/, "A");
    nodes.push(
      path(
        `M ${String(centre.x)} ${String(centre.y)} L ${String(round(a.x))} ${String(round(a.y))} ${arc} Z`,
        {
          fill,
          strokeWidth: 1,
        },
      ),
    );
    const middle = onCircle(centre, PIE_RADIUS, start - sweep / 2);
    nodes.push(
      labelToward(
        middle,
        { x: middle.x - centre.x, y: middle.y - centre.y },
        String(i + 1),
        8,
        11,
      ),
    );
    start = from;
  });

  let y = PIE_CENTRE_Y + PIE_RADIUS + 30;
  const unit = figure.unit ?? "";
  figure.slices.forEach((slice, i) => {
    nodes.push(
      rect(12, y - 9, 12, 11, {
        fill: SLICE_FILL[i % SLICE_FILL.length],
        stroke: "ink",
        strokeWidth: 1,
      }),
      textNode(
        { x: 30, y },
        `${String(i + 1)}. ${slice.label}: ${formatNumber(slice.value)}${unit === "%" || unit === "°" ? unit : unit ? ` ${unit}` : ""}`,
        "start",
        11,
      ),
    );
    y += 16;
  });
  return { width: WIDTH, height: round(y), nodes };
}
