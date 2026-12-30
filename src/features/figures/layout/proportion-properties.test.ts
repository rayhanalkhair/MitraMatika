// Over many generated labels: a longer label is never drawn shorter, equal marks are equal,
// right angles are right and nothing leaves the frame.
import { describe, expect, it } from "vitest";
import type { FigureScene, Point } from "../scene";
import { compareSizes, sizesOf } from "./proportion";
import { layoutQuadrilateral } from "./quadrilateral";
import { layoutSolid } from "./solid";
import { expectInside, flatten, parsed } from "./test-support";
import { layoutTriangle } from "./triangle";

const LABELS = [
  undefined,
  "x",
  "2x",
  "3x",
  "1/2 x",
  "x + 3",
  "x + 5",
  "2x + 1",
  "(2x) cm",
  "4 cm",
  "6 cm",
  "10 cm",
  "12",
  "?",
  "y",
  "2(x+3)",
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

const measure = (label: string | undefined) => (label ? { label } : {});

const orderOf = (a: string | undefined, b: string | undefined) => {
  const [x, y] = sizesOf([measure(a), measure(b)]);
  return compareSizes(x, y);
};

/** What a drawn pair breaks of what the labels say; nothing when the labels say nothing. */
function broken(
  a: string | undefined,
  b: string | undefined,
  drawn: [number, number],
): boolean {
  const order = orderOf(a, b);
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

it("keeps triangles true to their labels, equal marks and right angle", () => {
  const pick = generator(7);
  const failures: string[] = [];
  for (let n = 0; n < CASES; n += 1) {
    const labels = [pick(LABELS), pick(LABELS), pick(LABELS)];
    const right = pick([false, false, true]);
    const equal = pick([undefined, undefined, [0, 1], [1, 2]]);
    const scene = layoutTriangle(
      parsed("triangle", {
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: labels.map(measure),
        ...(right ? { rightAngleAt: "B" } : {}),
        ...(equal ? { equalSides: equal } : {}),
      }),
    );
    expectInside(scene);
    const [a, b, c] = cornersOf(scene);
    const drawn = [distance(a, b), distance(b, c), distance(c, a)];
    const what = JSON.stringify({ labels, right, equal, drawn: drawn.map(Math.round) });

    if (right) {
      const dot = (a.x - b.x) * (c.x - b.x) + (a.y - b.y) * (c.y - b.y);
      if (Math.abs(dot / (drawn[0] * drawn[1])) > 0.01) failures.push(`angle ${what}`);
    }
    // A side marked equal says what its partner says.
    const said = labels.map((label, i) =>
      label === undefined && equal?.includes(i)
        ? labels[equal[0] === i ? equal[1] : equal[0]]
        : label,
    );
    // The side opposite the right angle cannot be a leg, nor marked equal to one.
    const hypotenuseTooShort =
      right && [0, 1].some((leg) => (orderOf(said[leg], said[2]) ?? -1) >= 0);
    const impossible =
      hypotenuseTooShort ||
      (right && equal?.includes(2) === true) ||
      (equal && Math.abs(orderOf(said[equal[0]], said[equal[1]]) ?? 0) === 1);
    if (equal && !(right && equal.includes(2))) {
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
      const what = JSON.stringify({ labels, height, drawn: drawn.map(Math.round) });
      if (broken(labels[0], labels[1], drawn)) failures.push(what);
      if (shape === "trapezoid" && Math.max(...drawn) / Math.min(...drawn) > 3.01) {
        failures.push(`unbounded ${what}`);
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});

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
            failures.push(JSON.stringify({ labels, drawn: drawn.map(Math.round) }));
          }
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  });
});
