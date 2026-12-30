// What every layout test checks: a drawing inside its box, made of react-pdf primitives, the same
// each time.
import { expect, it } from "vitest";
import { FIGURE_SAMPLES } from "../samples";
import { assertPdfSafe, type FigureScene, type SceneNode } from "../scene";
import { figureSchema, type FigureKind, type FigureOf } from "../spec";

export const flatten = (nodes: SceneNode[]): SceneNode[] =>
  nodes.flatMap((node) => (node.t === "g" ? flatten(node.children) : [node]));

export const textsOf = (scene: FigureScene) =>
  flatten(scene.nodes).flatMap((node) => (node.t === "text" ? [node.text] : []));

export function parsed<K extends FigureKind>(_kind: K, input: unknown): FigureOf<K> {
  return figureSchema.parse(input) as FigureOf<K>;
}

export function expectInside(scene: FigureScene) {
  assertPdfSafe(scene);
  expect(scene.width).toBe(320);
  for (const node of flatten(scene.nodes)) {
    if (node.t === "text") {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.x).toBeLessThanOrEqual(scene.width);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeLessThanOrEqual(scene.height);
    }
    if (node.t === "line") {
      for (const x of [node.x1, node.x2]) {
        expect(x).toBeGreaterThanOrEqual(-1);
        expect(x).toBeLessThanOrEqual(scene.width + 1);
      }
    }
  }
}

export function testSamples<K extends FigureKind>(
  kind: K,
  names: (keyof typeof FIGURE_SAMPLES)[],
  layout: (figure: FigureOf<K>) => FigureScene,
) {
  it.each(names)("draws the %s inside its box, the same every time", (name) => {
    const scene = layout(parsed(kind, FIGURE_SAMPLES[name]));
    expectInside(scene);
    expect(scene).toMatchSnapshot();
  });
}
