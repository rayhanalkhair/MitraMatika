import { dot, line, textNode, type FigureScene, type SceneNode } from "../scene";
import type { FigureOf } from "../spec";
import { arrowHead, formatNumber, labelToward, textWidth, ticks, WIDTH } from "./shared";

const HEIGHT = 84;
const BASE = 46;
const LEFT = 22;
const RIGHT = WIDTH - 22;

export function layoutNumberLine(figure: FigureOf<"number_line">): FigureScene {
  const { min, max, step } = figure;
  const span = max - min;
  const x = (value: number) =>
    LEFT + ((Math.min(max, Math.max(min, value)) - min) / span) * (RIGHT - LEFT);
  const at = (value: number) => ({ x: x(value), y: BASE });
  const nodes: SceneNode[] = [
    line({ x: LEFT - 16, y: BASE }, { x: RIGHT + 16, y: BASE }),
    arrowHead({ x: RIGHT + 16, y: BASE }, { x: 1, y: 0 }),
    arrowHead({ x: LEFT - 16, y: BASE }, { x: -1, y: 0 }),
  ];

  // Ticks count from `min`, so both ends are on the line.
  const values = ticks(0, span, step).map((v) => Number((min + v).toPrecision(12)));
  const widest = Math.max(...values.map((v) => textWidth(formatNumber(v), 11)));
  // Numbers that would run into each other are written on every other tick.
  const spacing = ((RIGHT - LEFT) * step) / span;
  const every = Math.max(1, Math.ceil((widest + 3) / spacing));
  values.forEach((value, i) => {
    nodes.push(
      line(
        { x: x(value), y: BASE - 4 },
        { x: x(value), y: BASE + 4 },
        { strokeWidth: 1 },
      ),
    );
    if (i % every === 0) {
      nodes.push(
        textNode({ x: x(value), y: BASE + 19 }, formatNumber(value), "middle", 11),
      );
    }
  });

  const end = (value: number, open: boolean, y: number) =>
    dot(
      { x: x(value), y },
      4.5,
      open ? { fill: "paper", stroke: "ink", strokeWidth: 1.5 } : {},
    );

  (figure.intervals ?? []).forEach((interval, i) => {
    const y = BASE - 10 - i * 8;
    const from = interval.from === undefined ? LEFT - 12 : x(interval.from);
    const to = interval.to === undefined ? RIGHT + 12 : x(interval.to);
    nodes.push(line({ x: from, y }, { x: to, y }, { strokeWidth: 3 }));
    if (interval.from === undefined) {
      nodes.push(arrowHead({ x: from - 2, y }, { x: -1, y: 0 }, 7));
    } else {
      nodes.push(end(interval.from, interval.fromOpen ?? false, y));
    }
    if (interval.to === undefined) {
      nodes.push(arrowHead({ x: to + 2, y }, { x: 1, y: 0 }, 7));
    } else {
      nodes.push(end(interval.to, interval.toOpen ?? false, y));
    }
  });

  for (const point of figure.points ?? []) {
    nodes.push(end(point.value, point.open ?? false, BASE));
    if (point.label) {
      nodes.push(labelToward(at(point.value), { x: 0, y: -1 }, point.label, 10, 12));
    }
  }
  return { width: WIDTH, height: HEIGHT, nodes };
}
