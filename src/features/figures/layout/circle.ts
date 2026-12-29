import {
  arcPath,
  circleNode,
  dot,
  line,
  onCircle,
  path,
  type FigureScene,
  type SceneNode,
} from "../scene";
import { degreesOf, type FigureOf } from "../spec";
import { labelToward, mid, sub, WIDTH } from "./shared";

const HEIGHT = 240;
const RADIUS = 88;
const CENTRE = { x: WIDTH / 2, y: HEIGHT / 2 };

export function layoutCircle(figure: FigureOf<"circle">): FigureScene {
  const nodes: SceneNode[] = [];
  const sector = figure.sector;
  const sweep = sector ? (degreesOf(sector) ?? 90) : 0;
  if (sector) {
    const start = onCircle(CENTRE, RADIUS, 0);
    // The arc's own move to its start becomes a line out from the centre.
    const arc = arcPath(CENTRE, RADIUS, 0, sweep).replace(/^M [^A]*A/, "A");
    nodes.push(
      path(
        `M ${String(CENTRE.x)} ${String(CENTRE.y)} L ${String(start.x)} ${String(start.y)} ${arc} Z`,
        { fill: "tone1" },
      ),
    );
  }
  nodes.push(circleNode(CENTRE, RADIUS), dot(CENTRE));
  if (figure.center) {
    nodes.push(labelToward(CENTRE, { x: -0.7, y: 0.7 }, figure.center, 8));
  }

  if (sector) {
    nodes.push(path(arcPath(CENTRE, 20, 0, sweep), { strokeWidth: 1 }));
    if (sector.label) {
      const at = onCircle(CENTRE, 40, sweep / 2);
      nodes.push(labelToward(at, { x: 0, y: 0 }, sector.label, 0));
    }
  }

  if (figure.diameter) {
    const left = onCircle(CENTRE, RADIUS, 180);
    const right = onCircle(CENTRE, RADIUS, 0);
    nodes.push(line(left, right));
    if (figure.diameter.label) {
      nodes.push(labelToward(CENTRE, { x: 0, y: -1 }, figure.diameter.label, 6));
    }
  }

  if (figure.radius) {
    // On a sector the radius is its flat side; otherwise a line up and to the right.
    const direction = sector ? 0 : 35;
    const end = onCircle(CENTRE, RADIUS, direction);
    nodes.push(line(CENTRE, end));
    if (figure.radius.label) {
      const middle = mid(CENTRE, end);
      nodes.push(
        labelToward(
          middle,
          sector ? { x: 0, y: 1 } : { x: -0.6, y: -0.8 },
          figure.radius.label,
          6,
        ),
      );
    }
  }

  if (figure.chord) {
    const half = Math.min(170, degreesOf(figure.chord) ?? 100) / 2;
    const from = onCircle(CENTRE, RADIUS, 270 - half);
    const to = onCircle(CENTRE, RADIUS, 270 + half);
    nodes.push(line(from, to), dot(from), dot(to));
    if (figure.chord.label) {
      const middle = mid(from, to);
      nodes.push(labelToward(middle, sub(CENTRE, middle), figure.chord.label, 6));
    }
  }
  return { width: WIDTH, height: HEIGHT, nodes };
}
