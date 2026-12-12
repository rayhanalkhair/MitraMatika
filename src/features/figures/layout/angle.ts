import {
  arcPath,
  dot,
  line,
  onCircle,
  path,
  type FigureScene,
  type SceneNode,
} from "../scene";
import { degreesOf, type FigureOf } from "../spec";
import { arrowHead, labelToward, sub, WIDTH } from "./shared";

// The angle of each gap: as given. The one unknown beside others is what is left of the straight
// line; otherwise the unknown ones share the room.
function gaps(figure: FigureOf<"angle">): number[] {
  const given = figure.angles.map(degreesOf);
  const sum = given.reduce<number>((total, a) => total + (a ?? 0), 0);
  const open = given.filter((a) => a === undefined).length;
  const room = sum < 180 ? 180 - sum : 360 - sum;
  const onLine = open === 1 && given.length > 1 && sum < 180;
  const share = onLine ? room : Math.min(70, Math.max(20, room / (open + 1)));
  return given.map((a) => a ?? share);
}

export function layoutAngle(figure: FigureOf<"angle">): FigureScene {
  const sizes = gaps(figure);
  const total = sizes.reduce((sum, a) => sum + a, 0);
  // With everything above the first arm the vertex sits low; past a half turn it is in the middle.
  const low = total <= 180;
  const height = low ? 190 : 260;
  const length = low ? 120 : 100;
  const vertex = { x: WIDTH / 2, y: low ? 160 : 130 };
  const nodes: SceneNode[] = [dot(vertex)];

  let at = 0;
  const bearings = [0, ...sizes.map((size) => (at += size))];
  bearings.forEach((deg, i) => {
    const end = onCircle(vertex, length, deg);
    nodes.push(line(vertex, end), arrowHead(end, sub(end, vertex)));
    nodes.push(labelToward(end, sub(end, vertex), figure.arms[i], 10));
  });
  nodes.push(labelToward(vertex, { x: 0, y: 1 }, figure.vertex, 8));

  figure.angles.forEach((mark, i) => {
    // Neighbouring arcs differ in radius, so they can be told apart.
    const radius = 24 + (i % 2) * 7;
    nodes.push(
      path(arcPath(vertex, radius, bearings[i], bearings[i + 1]), { strokeWidth: 1 }),
    );
    if (mark.label) {
      const middle = onCircle(vertex, radius + 22, (bearings[i] + bearings[i + 1]) / 2);
      nodes.push(labelToward(middle, { x: 0, y: 0 }, mark.label, 0));
    }
  });
  return { width: WIDTH, height, nodes };
}
