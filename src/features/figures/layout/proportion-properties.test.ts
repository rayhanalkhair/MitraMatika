// Over labels made from known lengths: a longer side is never drawn shorter, equal marks are
// equal, right angles are right and nothing leaves the frame.
import { describe, expect, it } from "vitest";
import type { FigureScene, Point } from "../scene";
import { layoutQuadrilateral } from "./quadrilateral";
import { layoutSolid } from "./solid";
import { expectInside, flatten, parsed } from "./test-support";
import { layoutTriangle } from "./triangle";

// Each label with the length it stands for: `a` times the variable plus `b`; a number is in
// millimetres. A label without one says nothing about length.
interface Made {
  label: string;
  variable?: string;
  a?: number;
  b?: number;
}

const times = (label: string, a: number, b = 0): Made => ({ label, variable: "x", a, b });
const fixed = (label: string, mm: number): Made => ({ label, a: 0, b: mm });

const LABELS: (Made | undefined)[] = [
  undefined,
  times("x", 1),
  times("2x", 2),
  times("3x", 3),
  times("1/2 x", 0.5),
  times("x + 3", 1, 3),
  times("x + 5", 1, 5),
  times("2x + 1", 2, 1),
  times("(2x) cm", 2),
  fixed("4 cm", 40),
  fixed("6 cm", 60),
  fixed("10 cm", 100),
  fixed("8 mm", 8),
  fixed("45 mm", 45),
  { label: "?" },
  { label: "2(x+3)" },
  { label: "y", variable: "y", a: 1, b: 0 },
];
const CASES = 400;

// Deterministic, so a failure repeats.
function generator(seed: number) {
  let state = seed;
  return <T>(list: readonly T[]): T => {
    state = (state * 48_271) % 2_147_483_647;
    return list[state % list.length];
  };
}

const measure = (made: Made | undefined) => (made ? { label: made.label } : {});

/** 1 when `x` is the longer for every positive value of the variable, -1, 0, or unknown. */
function orderOf(x: Made | undefined, y: Made | undefined) {
  if (x?.a === undefined || y?.a === undefined) return undefined;
  if (x.variable !== y.variable) return undefined;
  const [a, b, c, d] = [x.a, x.b ?? 0, y.a, y.b ?? 0];
  if (a === c && b === d) return 0;
  if (a >= c && b >= d) return 1;
  return a <= c && b <= d ? -1 : undefined;
}

/** What a drawn pair breaks of what the lengths say; nothing when they say nothing. */
function broken(
  x: Made | undefined,
  y: Made | undefined,
  drawn: [number, number],
): boolean {
  const order = orderOf(x, y);
  if (order === undefined) return false;
  const ratio = drawn[0] / drawn[1];
  if (order === 0) return Math.abs(ratio - 1) > 0.01;
  return order === 1 ? ratio <= 1 : ratio >= 1;
}

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);

function cornersOf(scene: FigureScene): Point[] {
  const outline = scene.nodes[0];
  if (outline.t !== "path") throw new Error("expected the outline first");
  const numbers = (outline.d.match(/-?[\d.]+/g) ?? []).map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({
    x: numbers[2 * i],
    y: numbers[2 * i + 1],
  }));
}

const linesOf = (scene: FigureScene) =>
  flatten(scene.nodes).flatMap((n) =>
    n.t === "line" ? [Math.hypot(n.x2 - n.x1, n.y2 - n.y1)] : [],
  );

it("keeps triangles true to their lengths, equal marks and a right angle at any corner", () => {
  const pick = generator(7);
  const failures: string[] = [];
  for (let n = 0; n < CASES * 3; n += 1) {
    const labels = [pick(LABELS), pick(LABELS), pick(LABELS)];
    const right = pick([-1, -1, 0, 1, 2]);
    const equal = pick([undefined, undefined, [0, 1], [1, 2], [0, 2]]);
    const scene = layoutTriangle(
      parsed("triangle", {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: labels.map(measure),
        ...(right >= 0 ? { rightAngleAt: "ABC"[right] } : {}),
        ...(equal ? { equalSides: equal } : {}),
      }),
    );
    expectInside(scene);
    const corners = cornersOf(scene);
    const drawn = [0, 1, 2].map((i) => distance(corners[i], corners[(i + 1) % 3]));
    const what = JSON.stringify({
      labels: labels.map((made) => made?.label),
      right,
      equal,
      drawn: drawn.map(Math.round),
    });

    // Side i runs from point i: the legs of a right angle at r are sides r and r + 2.
    const opposite = (right + 1) % 3;
    const legs = [right, (right + 2) % 3];
    if (right >= 0) {
      const [p, q, r] = [right, (right + 1) % 3, (right + 2) % 3].map((i) => corners[i]);
      const dot = (q.x - p.x) * (r.x - p.x) + (q.y - p.y) * (r.y - p.y);
      if (Math.abs(dot / (distance(p, q) * distance(p, r))) > 0.01) {
        failures.push(`angle ${what}`);
      }
    }
    // A side marked equal says what its partner says.
    const said = labels.map((made, i) =>
      made === undefined && equal?.includes(i)
        ? labels[equal[0] === i ? equal[1] : equal[0]]
        : made,
    );
    // The side opposite the right angle cannot be a leg, nor marked equal to one.
    const marksHypotenuse = right >= 0 && equal?.includes(opposite) === true;
    const impossible =
      marksHypotenuse ||
      (right >= 0 &&
        legs.some((leg) => (orderOf(said[leg], said[opposite]) ?? -1) >= 0)) ||
      (equal !== undefined &&
        Math.abs(orderOf(said[equal[0]], said[equal[1]]) ?? 0) === 1) ||
      // Marked equal: a number and a variable plus a number that is already past it.
      (equal !== undefined &&
        said[equal[0]]?.variable !== said[equal[1]]?.variable &&
        equal.some((i) => (said[i]?.b ?? 0) > 0 && said[i]?.variable !== undefined));
    if (equal && !marksHypotenuse) {
      const ratio = drawn[equal[0]] / drawn[equal[1]];
      if (Math.abs(ratio - 1) > 0.01) failures.push(`equal ${what}`);
    }
    if (impossible) continue;
    for (const [i, j] of [
      [0, 1],
      [1, 2],
      [2, 0],
    ]) {
      if (broken(said[i], said[j], [drawn[i], drawn[j]])) failures.push(`order ${what}`);
    }
  }
  expect(failures.slice(0, 5)).toEqual([]);
});

describe("quadrilaterals true to their labels", () => {
  function draw(shape: string, extra: object) {
    const scene = layoutQuadrilateral(
      parsed("quadrilateral", {
        kind: "quadrilateral",
        shape,
        points: ["A", "B", "C", "D"],
        ...extra,
      }),
    );
    expectInside(scene);
    return cornersOf(scene);
  }

  // The two parts compared, and how long the drawing makes them.
  const SHAPES = {
    rectangle: { parts: [0, 1], key: "sides" },
    parallelogram: { parts: [0, 1], key: "sides" },
    trapezoid: { parts: [0, 2], key: "sides" },
    kite: { parts: [0, 2], key: "sides" },
    rhombus: { parts: [0, 1], key: "diagonals" },
  } as const;

  it.each(Object.keys(SHAPES) as (keyof typeof SHAPES)[])("%s", (shape) => {
    const pick = generator(11);
    const { parts, key } = SHAPES[shape];
    const failures: string[] = [];
    for (let n = 0; n < CASES; n += 1) {
      const labels = [pick(LABELS), pick(LABELS)];
      const height =
        shape === "trapezoid" || shape === "parallelogram" ? pick(LABELS) : undefined;
      const list = Array.from({ length: parts[1] + 1 }, (_, i) =>
        measure(labels[parts.indexOf(i as never)]),
      );
      const p = draw(shape, {
        [key]: list,
        ...(height ? { height: measure(height) } : {}),
      });
      const drawn = parts.map((i) =>
        key === "diagonals" ? distance(p[i], p[i + 2]) : distance(p[i], p[(i + 1) % 4]),
      ) as [number, number];
      const what = JSON.stringify({
        labels: labels.map((made) => made?.label),
        height: height?.label,
        drawn: drawn.map(Math.round),
      });
      if (broken(labels[0], labels[1], drawn)) failures.push(what);
      if (shape === "trapezoid" && Math.max(...drawn) / Math.min(...drawn) > 3.01) {
        failures.push(`unbounded ${what}`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});

// Whether a trapezoid with AB parallel to CD has these four lengths, with room to spare.
function exists([ab, bc, cd, da]: number[]) {
  const gap = Math.abs(ab - cd);
  if (Math.max(ab, cd) > 2.8 * Math.min(ab, cd)) return false;
  if (gap < 1e-9) return Math.abs(bc - da) < 1e-9;
  return Math.abs(bc - da) < 0.85 * gap && bc + da > 1.15 * gap;
}

// All four sides labelled, in one variable or in numbers: where some x makes a real trapezoid.
it.each(["x", undefined])(
  "keeps every side of a trapezoid in order, its legs too (%s)",
  (variable) => {
    const pick = generator(17);
    const family = LABELS.filter(
      (made) => made?.a !== undefined && made.variable === variable,
    );
    // The variable is in centimetres, like the numbers.
    const lengthAt = (made: Made, x: number) =>
      (made.a ?? 0) * x * 10 + (made.b ?? 0) * (variable ? 10 : 1);
    const failures: string[] = [];
    let judged = 0;
    for (let n = 0; n < CASES; n += 1) {
      const labels = [pick(family), pick(family), pick(family), pick(family)] as Made[];
      const real = [0.5, 1, 2, 4, 8, 20, 100].some((x) =>
        exists(labels.map((made) => lengthAt(made, x))),
      );
      if (!real) continue;
      judged += 1;
      const scene = layoutQuadrilateral(
        parsed("quadrilateral", {
          kind: "quadrilateral",
          shape: "trapezoid",
          points: ["A", "B", "C", "D"],
          sides: labels.map(measure),
        }),
      );
      expectInside(scene);
      const p = cornersOf(scene);
      const drawn = [0, 1, 2, 3].map((i) => distance(p[i], p[(i + 1) % 4]));
      for (let i = 0; i < 4; i += 1) {
        for (let j = i + 1; j < 4; j += 1) {
          if (broken(labels[i], labels[j], [drawn[i], drawn[j]])) {
            failures.push(
              JSON.stringify({
                labels: labels.map((made) => made.label),
                drawn: drawn.map(Math.round),
              }),
            );
          }
        }
      }
    }
    expect(judged).toBeGreaterThan(40);
    expect(failures.slice(0, 5)).toEqual([]);
  },
  30_000,
);

describe("solids true to their labels", () => {
  // A unit of depth is drawn this long.
  const DEPTH = Math.hypot(0.45, 0.35);
  const SHAPES: Record<
    string,
    { parts: string[]; sizes: (scene: FigureScene) => number[] }
  > = {
    cuboid: {
      parts: ["length", "height", "width"],
      sizes: (scene) => {
        const lines = linesOf(scene);
        return [lines[0], lines[3], lines[2] / DEPTH];
      },
    },
    prism: {
      parts: ["side", "height", "length"],
      sizes: (scene) => {
        const [a, b, c] = cornersOf(scene);
        // The edge from the right of the front face to the back.
        const lines = linesOf(scene);
        return [distance(a, b), Math.abs(c.y - a.y), lines[4] / DEPTH];
      },
    },
    cylinder: {
      parts: ["height", "radius"],
      sizes: (scene) => [linesOf(scene)[0], linesOf(scene)[2]],
    },
    cone: {
      parts: ["height", "radius"],
      sizes: (scene) => [linesOf(scene)[3], linesOf(scene)[2]],
    },
    pyramid: {
      parts: ["height", "side"],
      sizes: (scene) => [linesOf(scene)[8], linesOf(scene)[0]],
    },
  };

  it.each(Object.keys(SHAPES))("%s", (shape) => {
    const pick = generator(13);
    const { parts, sizes } = SHAPES[shape];
    const failures: string[] = [];
    for (let n = 0; n < CASES; n += 1) {
      const labels = parts.map(() => pick(LABELS.slice(1)));
      const scene = layoutSolid(
        parsed("solid", {
          kind: "solid",
          shape,
          ...Object.fromEntries(parts.map((part, i) => [part, measure(labels[i])])),
        }),
      );
      expectInside(scene);
      const drawn = sizes(scene);
      for (let i = 0; i < parts.length; i += 1) {
        for (let j = i + 1; j < parts.length; j += 1) {
          if (broken(labels[i], labels[j], [drawn[i], drawn[j]])) {
            failures.push(
              JSON.stringify({
                labels: labels.map((made) => made?.label),
                drawn: drawn.map(Math.round),
              }),
            );
          }
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
