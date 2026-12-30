// What the model means by a figure it did not write the way spec.ts wants it. Only shape is
// rewritten, never a size or a point made up; what is not understood is passed on as it is, so the
// strict reader refuses it. For model answers only: stored figures and edits are read as written.
import { LABEL_MAX, plainText, QUADRILATERALS } from "./spec";

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// A size as written in Indonesian: a decimal comma, and a dot between thousands.
const SIZE = /^([1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?)\s*(mm|cm|dm|m|km)?$/;
const DEGREES = /^(\d+(?:[.,]\d+)?)\s*(?:°|derajat)?$/;

function numberIn(text: string, pattern: RegExp): number | undefined {
  const written = pattern.exec(plainText(text))?.[1];
  if (written === undefined) return undefined;
  const grouped = /^[1-9]\d{0,2}(?:\.\d{3})+(?:,|$)/.test(written);
  return Number((grouped ? written.replace(/\./g, "") : written).replace(",", "."));
}

const labelled = (label: unknown) =>
  typeof label === "number" && Number.isFinite(label) ? String(label) : label;

const withLabel = (item: unknown) =>
  isFields(item) && "label" in item ? { ...item, label: labelled(item.label) } : item;

/** A measured part (`length`) or an angle mark (`degrees`), however it was given. */
function part(value: unknown, key: "length" | "degrees"): unknown {
  const pattern = key === "length" ? SIZE : DEGREES;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return value;
    return value > 0 ? { [key]: value } : {};
  }
  if (typeof value === "string") {
    if (value.trim() === "") return {};
    const size = numberIn(value, pattern);
    if (size === undefined) return { label: value };
    return size > 0 ? { [key]: size, label: value } : { label: value };
  }
  if (!isFields(value)) return value;

  const mark = { ...value };
  if (mark.label !== undefined) mark.label = labelled(mark.label);
  const given = mark[key];
  if (typeof given === "number" && given <= 0) mark[key] = undefined;
  if (typeof given === "string") {
    const size = numberIn(given, pattern);
    if (size !== undefined) {
      mark[key] = size > 0 ? size : undefined;
      // A unit or degree sign is how the question writes the size: it is drawn that way too.
      const bare = /^[\d.,\s]*$/.test(plainText(given));
      if (size > 0 && !bare && (mark.label ?? "") === "") mark.label = given;
    } else if (given.length <= LABEL_MAX) {
      // "x" or "?": what is asked, not a size.
      mark[key] = undefined;
      if ((mark.label ?? "") === "" && given.trim() !== "") mark.label = given;
    }
  }
  return mark;
}

const measure = (value: unknown) => part(value, "length");
const angleMark = (value: unknown) => part(value, "degrees");

/** The index in `names` of what `key` names, in either letter order ("AB" or "BA"). */
function namedBy(names: readonly (readonly string[])[], key: string): number {
  const wanted = plainText(key).replace(/^(?:sisi|sudut|diagonal|∠)\s*/i, "");
  return names.findIndex((letters) =>
    [letters.join(""), [...letters].reverse().join("")].includes(wanted),
  );
}

// `{"BC": .., "AB": ..}` as the array the spec wants; unchanged unless every key names one part.
function inOrder(value: unknown, names: readonly (readonly string[])[]): unknown {
  if (!isFields(value)) return value;
  const placed = new Map<number, unknown>();
  for (const [key, item] of Object.entries(value)) {
    const index = namedBy(names, key);
    if (index < 0 || placed.has(index)) return value;
    placed.set(index, item);
  }
  const length = Math.max(0, ...[...placed.keys()].map((index) => index + 1));
  return Array.from({ length }, (_, index) => placed.get(index) ?? {});
}

function list(
  value: unknown,
  names: readonly (readonly string[])[],
  read: (item: unknown) => unknown,
): unknown {
  const items = inOrder(value, names);
  return Array.isArray(items)
    ? (items as unknown[]).map((item) => (item === null ? item : read(item)))
    : items;
}

const pointName = (point: unknown) => {
  if (!isFields(point)) return point;
  const name = point.label ?? point.name;
  return typeof name === "string" ? name : point;
};

// "sudut B" or "∠ABC": the point itself, or the middle one of three.
function cornerNamed(value: string, points: readonly string[]): string {
  const written = plainText(value).replace(/^(?:sudut|angle|∠)\s*/i, "");
  if (points.includes(written)) return written;
  for (const before of points) {
    for (const at of points) {
      if (points.some((after) => written === `${before}${at}${after}`)) return at;
    }
  }
  return value;
}

// `true` names no corner: left as written, so the strict reader refuses the figure.
function rightAngle(value: unknown, points: readonly string[]): unknown {
  if (value === false) return undefined;
  if (typeof value === "number") return points[value] ?? value;
  return typeof value === "string" ? cornerNamed(value, points) : value;
}

function equalSides(value: unknown, sides: readonly (readonly string[])[]): unknown {
  if (value === false) return undefined;
  if (!Array.isArray(value)) return value;
  return (value as unknown[]).map((side) => {
    const index = typeof side === "string" ? namedBy(sides, side) : -1;
    return index < 0 ? side : index;
  });
}

function polygon(figure: Fields): Fields {
  const points = Array.isArray(figure.points)
    ? figure.points.map(pointName)
    : figure.points;
  const corners = Array.isArray(points)
    ? points.filter((point): point is string => typeof point === "string")
    : [];
  // Names only place keyed parts when every corner has one.
  const named = Array.isArray(points) && corners.length === points.length ? corners : [];
  const sides = named.map((point, i) => [point, named[(i + 1) % named.length]]);
  const diagonals =
    named.length === 4
      ? [
          [named[0], named[2]],
          [named[1], named[3]],
        ]
      : [];
  const triangle = figure.kind === "triangle";
  return {
    ...figure,
    points,
    sides: list(figure.sides, sides, measure),
    ...(triangle
      ? {
          angles: list(
            figure.angles,
            named.map((point) => [point]),
            angleMark,
          ),
          rightAngleAt: rightAngle(figure.rightAngleAt, named),
          equalSides: equalSides(figure.equalSides, sides),
        }
      : {
          diagonals: list(figure.diagonals, diagonals, measure),
          height: measure(figure.height),
          angle: bareDegrees(figure.angle),
        }),
  };
}

function bareDegrees(value: unknown): unknown {
  if (typeof value === "string") {
    const size = numberIn(value, DEGREES);
    if (size === undefined) return value.length <= LABEL_MAX ? undefined : value;
    return size > 0 ? size : undefined;
  }
  return typeof value === "number" && value <= 0 ? undefined : value;
}

// The smallest whole range that holds the values and zero, with a unit to spare on each side.
const span = (values: readonly number[]): [number, number] => [
  Math.floor(Math.min(0, ...values)) - 1,
  Math.ceil(Math.max(0, ...values)) + 1,
];

function plane(figure: Fields): Fields {
  const listed = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const points = listed(figure.points).map(withLabel);
  const segments = listed(figure.segments).map(withLabel);
  const drawn = [
    ...points,
    ...segments.flatMap((s) => (isFields(s) ? [s.from, s.to] : [s])),
    ...listed(figure.shaded),
  ];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const point of drawn) {
    if (!isFields(point)) continue;
    if (Number.isFinite(point.x)) xs.push(point.x as number);
    if (Number.isFinite(point.y)) ys.push(point.y as number);
  }
  const usable =
    drawn.length > 0 && xs.length === drawn.length && ys.length === xs.length;
  return {
    ...figure,
    ...(Array.isArray(figure.points) ? { points } : {}),
    ...(Array.isArray(figure.segments) ? { segments } : {}),
    ...(usable ? { x: figure.x ?? span(xs), y: figure.y ?? span(ys) } : {}),
  };
}

// A right triangle is only known when its right angle names one of its corners.
function namesCorner(figure: Fields): boolean {
  const points = Array.isArray(figure.points) ? figure.points.map(pointName) : [];
  const corners = points.filter((point) => typeof point === "string");
  const at = rightAngle(figure.rightAngleAt, corners);
  return typeof at === "string" && corners.includes(at);
}

function kindOf(figure: Fields): Fields {
  const given = figure.kind ?? figure.type;
  if (typeof given !== "string") return figure;
  const word = given
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (word === "segitiga" || (word === "right_triangle" && namesCorner(figure))) {
    return { ...figure, kind: "triangle" };
  }
  return (QUADRILATERALS as readonly string[]).includes(word)
    ? { ...figure, kind: "quadrilateral", shape: word }
    : { ...figure, kind: given };
}

function shaped(figure: Fields): Fields {
  switch (figure.kind) {
    case "triangle":
    case "quadrilateral":
      return polygon(figure);
    case "circle":
      return {
        ...figure,
        radius: measure(figure.radius),
        diameter: measure(figure.diameter),
        sector: angleMark(figure.sector),
        chord: angleMark(figure.chord),
      };
    case "angle":
      return { ...figure, angles: list(figure.angles, [], angleMark) };
    case "solid": {
      const parts = [
        "side",
        "length",
        "width",
        "height",
        "radius",
        "diameter",
        "slant",
      ].map((key): [string, unknown] => [key, measure(figure[key])]);
      return { ...figure, ...Object.fromEntries(parts) };
    }
    case "coordinate":
      return plane(figure);
    case "number_line":
      return Array.isArray(figure.points)
        ? { ...figure, points: figure.points.map(withLabel) }
        : figure;
    default:
      return figure;
  }
}

export function normalizeFigure(input: unknown): unknown {
  if (!isFields(input)) return input;
  try {
    const figure = shaped(kindOf(input));
    // A part that was not there stays not there.
    return Object.fromEntries(
      Object.entries(figure).filter(([, value]) => value !== undefined),
    );
  } catch {
    return input;
  }
}
