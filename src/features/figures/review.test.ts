// Figures a review found drawn or described differently from what they say.
import { describe, expect, it } from "vitest";
import { figureAlt } from "./alt";
import { checkFigure } from "./checks";
import { layoutFigure } from "./layout";
import type { FigureScene, SceneNode } from "./scene";
import { figureSchema } from "./spec";

const flat = (nodes: SceneNode[]): SceneNode[] =>
  nodes.flatMap((node) => (node.t === "g" ? flat(node.children) : [node]));

const spec = (input: unknown) => figureSchema.parse(input);

function sceneOf(input: unknown): FigureScene {
  const layout = layoutFigure(spec(input));
  if (layout.type !== "scene") throw new Error("not a drawing");
  return layout.scene;
}

// The corners of the outline, which is the first closed path.
function corners(input: unknown) {
  const outline = flat(sceneOf(input).nodes).find(
    (n) => n.t === "path" && n.d.endsWith("Z"),
  );
  if (outline?.t !== "path") throw new Error("no outline");
  const numbers = (outline.d.match(/-?[\d.]+/g) ?? []).map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => ({
    x: numbers[2 * i],
    y: numbers[2 * i + 1],
  }));
}

interface P {
  x: number;
  y: number;
}
const length = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const angleAt = (at: P, a: P, b: P) => {
  const u = { x: a.x - at.x, y: a.y - at.y };
  const v = { x: b.x - at.x, y: b.y - at.y };
  return (
    (Math.acos((u.x * v.x + u.y * v.y) / (length(at, a) * length(at, b))) * 180) / Math.PI
  );
};

describe("the description says only what the drawing shows", () => {
  it("leaves out lengths and angles that have no label", () => {
    expect(
      figureAlt(
        spec({
          kind: "solid",
          shape: "cuboid",
          length: { length: 10 },
          width: { length: 4 },
          height: { length: 6 },
        }),
      ),
    ).toBe("Balok.");
    expect(
      figureAlt(
        spec({
          kind: "quadrilateral",
          shape: "parallelogram",
          points: ["A", "B", "C", "D"],
          angle: 60,
        }),
      ),
    ).toBe("Jajargenjang ABCD.");
  });
});

describe("a coordinate plane with long numbers", () => {
  it("keeps every axis label inside the drawing", () => {
    const scene = sceneOf({ kind: "coordinate", x: [0, 10], y: [0, 100_000] });
    for (const node of flat(scene.nodes)) {
      if (node.t !== "text" || node.anchor !== "end") continue;
      expect(node.x - node.text.length * node.size * 0.55).toBeGreaterThanOrEqual(0);
    }
  });

  it("does not let the numbers along the bottom run into each other", () => {
    const scene = sceneOf({ kind: "coordinate", x: [0, 120_000], y: [0, 10] });
    const along = flat(scene.nodes).flatMap((n) =>
      n.t === "text" && n.anchor === "middle" && n.size === 10 ? [n] : [],
    );
    along.slice(1).forEach((node, i) => {
      const half = (node.text.length + along[i].text.length) * 10 * 0.55 * 0.5;
      expect(node.x - along[i].x).toBeGreaterThanOrEqual(half);
    });
  });
});

describe("triangles follow what is said about them", () => {
  const triangle = { kind: "triangle", points: ["A", "B", "C"] };

  it("draws a lone obtuse angle obtuse, at its own corner", () => {
    const [a, b, c] = corners({ ...triangle, angles: [{}, { degrees: 120 }] });
    expect(angleAt(b, a, c)).toBeCloseTo(120, 0);
  });

  it("uses equal sides with one angle", () => {
    // Sides 0 and 2 meet at A: B and C are the equal angles.
    const [a, b, c] = corners({
      ...triangle,
      angles: [{ degrees: 100, label: "100°" }],
      equalSides: [0, 2],
    });
    expect(angleAt(a, b, c)).toBeCloseTo(100, 0);
    expect(angleAt(b, a, c)).toBeCloseTo(40, 0);
  });

  it("reads the size of an angle from its label", () => {
    const [a, b, c] = corners({ ...triangle, angles: [{ label: "110°" }] });
    expect(angleAt(a, b, c)).toBeCloseTo(110, 0);
  });
});

describe("an angle beside others with no size", () => {
  const angle = {
    kind: "angle",
    vertex: "O",
    arms: ["A", "B", "C"],
    angles: [{ degrees: 30, label: "30°" }, { label: "x°" }],
  };

  // Complement or supplement cannot be told from the figure, so it is not guessed.
  it("is refused rather than drawn by a guess", () => {
    expect(checkFigure(spec(angle), ["30"])).toEqual([
      "Besar setiap sudut pada gambar harus diisi.",
    ]);
    const full = { ...angle, angles: [angle.angles[0], { degrees: 60, label: "x°" }] };
    expect(checkFigure(spec(full), ["30"])).toEqual([]);
  });
});

describe("sides given by their labels only", () => {
  const points = ["A", "B", "C"];

  it("draws an isosceles triangle with its equal sides equal", () => {
    const [a, b, c] = corners({
      kind: "triangle",
      points,
      sides: [{ label: "8 cm" }, { label: "5 cm" }, { label: "5 cm" }],
    });
    expect(length(b, c)).toBeCloseTo(length(c, a), 0);
    expect(length(a, b) / length(b, c)).toBeCloseTo(1.6, 1);
  });

  it("draws a parallelogram to its labelled sides and height", () => {
    const figure = {
      kind: "quadrilateral",
      shape: "parallelogram",
      points: ["A", "B", "C", "D"],
      sides: [{ label: "12 cm" }, { label: "10 cm" }],
      height: { label: "4 cm" },
    };
    const [a, b, c] = corners(figure);
    expect(length(b, c) / length(a, b)).toBeCloseTo(10 / 12, 1);
    const line = flat(sceneOf(figure).nodes).find((n) => n.t === "line" && n.dash);
    if (line?.t !== "line") throw new Error("no height");
    expect(Math.abs(line.y2 - line.y1) / length(a, b)).toBeCloseTo(4 / 12, 1);
  });
});

describe("quadrilaterals follow their sides and heights", () => {
  const base = { kind: "quadrilateral", points: ["A", "B", "C", "D"] };

  it("draws a kite's short sides short", () => {
    const [a, b, c, d] = corners({
      ...base,
      shape: "kite",
      sides: [{ length: 5 }, { length: 5 }, { length: 12 }, { length: 12 }],
    });
    expect(length(a, b)).toBeLessThan(length(c, d));
    expect(length(b, c)).toBeLessThan(length(d, a));
  });

  const heightLine = (input: unknown) => {
    const line = flat(sceneOf(input).nodes).find((n) => n.t === "line" && n.dash);
    if (line?.t !== "line") throw new Error("no height");
    return length({ x: line.x1, y: line.y1 }, { x: line.x2, y: line.y2 });
  };

  it("draws a parallelogram as high as it says", () => {
    const figure = {
      ...base,
      shape: "parallelogram",
      sides: [{ length: 10 }, { length: 6 }],
      height: { length: 3, label: "3 cm" },
    };
    const [a, b] = corners(figure);
    expect(heightLine(figure) / length(a, b)).toBeCloseTo(0.3, 1);
  });

  it("draws the height of a rhombus to its side, not to its middle", () => {
    const figure = {
      ...base,
      shape: "rhombus",
      diagonals: [{ length: 16 }, { length: 12 }],
      height: { length: 9.6, label: "9,6 cm" },
    };
    const [a, b] = corners(figure);
    // Height over side: 9,6 / 10.
    const lines = flat(sceneOf(figure).nodes).filter((n) => n.t === "line" && n.dash);
    const height = lines.at(-1);
    if (height?.t !== "line") throw new Error("no height");
    expect(
      length({ x: height.x1, y: height.y1 }, { x: height.x2, y: height.y2 }) /
        length(a, b),
    ).toBeCloseTo(0.96, 1);
  });
});

describe("checks", () => {
  const circle = { kind: "circle", radius: { label: "3,5 cm" } };

  it.each(["$3{,}5$ cm", "Jari-jarinya $3{,}5\\text{ cm}$."])(
    "reads the number in %s",
    (stem) => {
      expect(checkFigure(spec(circle), [stem])).toEqual([]);
    },
  );

  it("reads a thousands space, and a right angle said in words", () => {
    const side = (label: string) => spec({ kind: "circle", radius: { label } });
    expect(checkFigure(side("1000 m"), ["Panjangnya $1\\,000$ m."])).toEqual([]);
    expect(checkFigure(side("90 cm"), ["Segitiga siku-siku."])).not.toEqual([]);
    const angle = spec({
      kind: "angle",
      vertex: "O",
      arms: ["A", "B"],
      angles: [{ degrees: 90, label: "90°" }],
    });
    expect(checkFigure(angle, ["Sudut siku-siku di O."])).toEqual([]);
  });

  it.each<[string, unknown]>([
    [
      "an angle label that is not the angle drawn",
      {
        kind: "angle",
        vertex: "O",
        arms: ["A", "B"],
        angles: [{ degrees: 30, label: "120°" }],
      },
    ],
    [
      "a sector label that is not the sector drawn",
      { kind: "circle", sector: { degrees: 30, label: "120°" } },
    ],
    [
      "a parallelogram higher than its slanted side",
      {
        kind: "quadrilateral",
        shape: "parallelogram",
        points: ["A", "B", "C", "D"],
        sides: [{ length: 10 }, { length: 6 }],
        height: { length: 8 },
      },
    ],
  ])("catches %s", (_name, input) => {
    expect(checkFigure(spec(input), ["120 30 10 6 8"])).not.toEqual([]);
  });
});

describe("spec", () => {
  it("reads null in a list of sides as a side with nothing to say", () => {
    const parsed = figureSchema.safeParse({
      kind: "triangle",
      points: ["A", "B", "C"],
      sides: [{ label: "6 cm" }, null, { label: "x" }],
      angles: [null, { degrees: 90 }],
    });
    expect(parsed.success).toBe(true);
  });

  it.each([
    ["$\\frac{\\sqrt{3}}{2}$", "√3/2"],
    ["$x \\le 3$", "x ≤ 3"],
    ["$\\overline{AB}$", "AB"],
  ])("reads %s as %s", (latex, plain) => {
    expect(spec({ kind: "circle", radius: { label: latex } })).toMatchObject({
      radius: { label: plain },
    });
  });
});
