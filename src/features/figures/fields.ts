// What a teacher may change on a figure, per kind: the labels written beside a shape and the data
// of a table, a chart, a plane or a number line. The kind and the number of parts stay. Pure, so
// the editor (in the browser) and its tests share it; the result is parsed by `parseFigure`.
import type { FigureSpec, Measure } from "./spec";

export type FieldKind = "text" | "number" | "check";

type Part = "side" | "height" | "radius" | "diameter" | "length" | "width" | "slant";
type PointRole = "point" | "from" | "to" | "corner";

/** The keys under `review.edit.figure.fields`. */
export type FieldLabel =
  | Part
  | `${PointRole}${"X" | "Y" | "Label"}`
  | "angle"
  | "diagonal"
  | "center"
  | "sector"
  | "chord"
  | `${"x" | "y"}${"Min" | "Max"}`
  | "coefficient"
  | "functionLabel"
  | "min"
  | "max"
  | "step"
  | `mark${"Value" | "Label" | "Open"}`
  | `interval${"From" | "FromOpen" | "To" | "ToOpen"}`
  | "header"
  | "cell"
  | "category"
  | "seriesName"
  | "value"
  | "xLabel"
  | "yLabel"
  | "sliceLabel"
  | "segmentLabel"
  | "sliceValue"
  | "unit"
  | "total";

export interface FigureField {
  path: (string | number)[];
  kind: FieldKind;
  label: FieldLabel;
  params?: Record<string, string | number>;
}

type Path = (string | number)[];

const field = (
  path: Path,
  kind: FieldKind,
  label: FieldLabel,
  params?: Record<string, string | number>,
): FigureField => ({ path, kind, label, ...(params ? { params } : {}) });

const text = (path: Path, label: FieldLabel, params?: Record<string, string | number>) =>
  field(path, "text", label, params);
const number = (
  path: Path,
  label: FieldLabel,
  params?: Record<string, string | number>,
) => field(path, "number", label, params);

function pointFields(path: Path, label: PointRole, n: number): FigureField[] {
  return [
    number([...path, "x"], `${label}X`, { n }),
    number([...path, "y"], `${label}Y`, { n }),
    text([...path, "label"], `${label}Label`, { n }),
  ];
}

/** Side i of a polygon runs from point i to the next one. */
const sideName = (points: readonly string[], i: number) =>
  `${points[i]}${points[(i + 1) % points.length]}`;

export function figureFields(figure: FigureSpec): FigureField[] {
  switch (figure.kind) {
    case "triangle":
      return [
        ...figure.points.map((_, i) =>
          text(["sides", i, "label"], "side", { name: sideName(figure.points, i) }),
        ),
        ...figure.points.map((point, i) =>
          text(["angles", i, "label"], "angle", { name: point }),
        ),
      ];
    case "quadrilateral": {
      const [a, b, c, d] = figure.points;
      return [
        ...figure.points.map((_, i) =>
          text(["sides", i, "label"], "side", { name: sideName(figure.points, i) }),
        ),
        ...(figure.height ? [text(["height", "label"], "height")] : []),
        ...(figure.diagonals ?? []).map((_, i) =>
          text(["diagonals", i, "label"], "diagonal", {
            name: i === 0 ? `${a}${c}` : `${b}${d}`,
          }),
        ),
      ];
    }
    case "circle":
      return [
        text(["center"], "center"),
        ...(["radius", "diameter", "sector", "chord"] as const).flatMap((part) =>
          figure[part] ? [text([part, "label"], part)] : [],
        ),
      ];
    case "angle":
      return figure.angles.map((_, i) =>
        text(["angles", i, "label"], "angle", {
          name: `${figure.arms[i]}${figure.vertex}${figure.arms[i + 1]}`,
        }),
      );
    case "solid":
      return (
        ["side", "length", "width", "height", "radius", "diameter", "slant"] as const
      ).flatMap((part) => (figure[part] ? [text([part, "label"], part)] : []));
    case "coordinate":
      return [
        number(["x", 0], "xMin"),
        number(["x", 1], "xMax"),
        number(["y", 0], "yMin"),
        number(["y", 1], "yMax"),
        ...(figure.points ?? []).flatMap((_, i) =>
          pointFields(["points", i], "point", i + 1),
        ),
        ...(figure.segments ?? []).flatMap((_, i) => [
          ...pointFields(["segments", i, "from"], "from", i + 1),
          ...pointFields(["segments", i, "to"], "to", i + 1),
          text(["segments", i, "label"], "segmentLabel", { n: i + 1 }),
        ]),
        ...(figure.functions ?? []).flatMap((fn, i) => [
          ...(fn.type === "linear" ? ["m", "c"] : ["a", "b", "c"]).map((name) =>
            number(["functions", i, name], "coefficient", { n: i + 1, name }),
          ),
          text(["functions", i, "label"], "functionLabel", { n: i + 1 }),
        ]),
        ...(figure.shaded ?? []).flatMap((_, i) =>
          pointFields(["shaded", i], "corner", i + 1),
        ),
      ];
    case "number_line":
      return [
        number(["min"], "min"),
        number(["max"], "max"),
        number(["step"], "step"),
        ...(figure.points ?? []).flatMap((_, i) => [
          number(["points", i, "value"], "markValue", { n: i + 1 }),
          text(["points", i, "label"], "markLabel", { n: i + 1 }),
          field(["points", i, "open"], "check", "markOpen", { n: i + 1 }),
        ]),
        ...(figure.intervals ?? []).flatMap((_, i) => [
          number(["intervals", i, "from"], "intervalFrom", { n: i + 1 }),
          field(["intervals", i, "fromOpen"], "check", "intervalFromOpen", { n: i + 1 }),
          number(["intervals", i, "to"], "intervalTo", { n: i + 1 }),
          field(["intervals", i, "toOpen"], "check", "intervalToOpen", { n: i + 1 }),
        ]),
      ];
    case "table":
      return [
        ...figure.headers.map((_, c) => text(["headers", c], "header", { n: c + 1 })),
        ...figure.rows.flatMap((row, r) =>
          row.map((_, c) => text(["rows", r, c], "cell", { row: r + 1, column: c + 1 })),
        ),
      ];
    case "bar_chart":
    case "line_chart": {
      const names = figure.kind === "bar_chart" ? figure.categories : figure.xs;
      const axis = figure.kind === "bar_chart" ? "categories" : "xs";
      return [
        ...names.map((_, i) => text([axis, i], "category", { n: i + 1 })),
        ...figure.series.flatMap((_, s) => [
          ...(figure.series.length > 1
            ? [text(["series", s, "name"], "seriesName", { n: s + 1 })]
            : []),
          ...names.map((name, i) =>
            number(["series", s, "values", i], "value", { series: s + 1, name }),
          ),
        ]),
        text(["xLabel"], "xLabel"),
        text(["yLabel"], "yLabel"),
      ];
    }
    case "pie_chart":
      return [
        ...figure.slices.flatMap((_, i) => [
          text(["slices", i, "label"], "sliceLabel", { n: i + 1 }),
          number(["slices", i, "value"], "sliceValue", { n: i + 1 }),
        ]),
        text(["unit"], "unit"),
        number(["total"], "total"),
      ];
  }
}

type Node = Record<string | number, unknown>;

const at = (root: unknown, path: Path): unknown =>
  path.reduce<unknown>(
    (node, key) =>
      typeof node === "object" && node !== null ? (node as Node)[key] : undefined,
    root,
  );

const written = (value: unknown, kind: FieldKind): string => {
  if (kind === "check") return value === true ? "1" : "";
  if (typeof value === "number") return String(value).replace(".", ",");
  return typeof value === "string" ? value : "";
};

/** The values the form starts with, in the order of `figureFields`. */
export const figureValues = (figure: FigureSpec): string[] =>
  figureFields(figure).map((f) => written(at(figure, f.path), f.kind));

// The drawn size beside a label: it follows a label that now says another size.
const DRAWN = [
  { key: "length", bare: /^(\d+(?:,\d+)?)\s*(?:mm|cm|dm|m|km)?$/ },
  { key: "degrees", bare: /^(\d+(?:,\d+)?)\s*°$/ },
] as const;

function relabel(holder: Node & Measure, label: string): void {
  for (const { key, bare } of DRAWN) {
    if (key in holder && bare.test(label)) Reflect.deleteProperty(holder, key);
  }
}

// The object at `path`, made where it is missing: an object, or a list before a number.
function reach(root: Node, path: Path): Node {
  let node = root;
  path.forEach((key, index) => {
    let next = node[key];
    if (typeof next !== "object" || next === null) {
      next = typeof path[index + 1] === "number" ? [] : {};
      node[key] = next;
    }
    node = next as Node;
  });
  return node;
}

// As typed in Indonesian, "1.200" is twelve hundred and "1,5" one and a half; "2.5" is still read
// as a decimal, since it cannot be a thousands group.
const GROUPED = /^-?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/;

function typedNumber(raw: string): number {
  const plain = GROUPED.test(raw) ? raw.replace(/\./g, "") : raw;
  return Number(plain.replace(",", "."));
}

/**
 * The figure with the form's values written into it, unparsed. A value left as it was changes
 * nothing; an emptied one is removed (a number the figure needs then fails to parse, and so does
 * text that is not a number).
 */
export function applyFigureValues(
  figure: FigureSpec,
  values: readonly string[],
): unknown {
  const next = structuredClone(figure) as unknown as Node;
  const before = figureValues(figure);
  figureFields(figure).forEach((f, index) => {
    const raw = (values[index] ?? "").trim();
    if (raw === before[index].trim()) return;
    const key = f.path[f.path.length - 1];
    const parent = f.path.slice(0, -1);
    const holder = reach(next, parent);
    if (f.path[0] === "rows" || f.path[0] === "headers") {
      holder[key] = raw;
    } else if (raw === "") {
      Reflect.deleteProperty(holder, key);
    } else if (f.kind === "check") {
      holder[key] = true;
    } else if (f.kind === "number") {
      const value = typedNumber(raw);
      holder[key] = Number.isFinite(value) ? value : raw;
    } else {
      holder[key] = raw;
      if (key === "label") relabel(holder, raw);
    }
  });
  // A list of measures may now have gaps: the schema reads a missing part as an empty one.
  return fillLists(next);
}

function fillLists(node: unknown): unknown {
  if (Array.isArray(node)) {
    return Array.from(node, (item: unknown) =>
      item === undefined ? {} : fillLists(item),
    );
  }
  if (typeof node !== "object" || node === null) return node;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [key, fillLists(value)]),
  );
}
