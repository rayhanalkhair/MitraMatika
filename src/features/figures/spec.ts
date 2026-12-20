// A figure spec: what the model may say about a figure (D-052, D-053). It is data only. Code turns
// it into a drawing, so no markup, path or style from the model ever reaches a renderer. Unknown
// keys are dropped, every string is plain text of bounded length and every number is bounded.
import { z } from "zod";

/** The most a stored spec may take, as UTF-8 JSON. */
export const FIGURE_MAX_BYTES = 8_192;
export const LABEL_MAX = 24;
export const CELL_MAX = 80;
const MAX_NUMBER = 1_000_000;
/** The most intervals an axis or a number line is cut into. */
export const MAX_AXIS_STEPS = 12;

// LaTeX the model may put in a label, read as the plain characters it stands for: a drawing holds
// text, not formulas.
export function plainText(text: string): string {
  return (
    text
      // Characters XML does not allow, then every run of white space as one space.

      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|\p{Surrogate}/gu, "")
      .replace(/\$|\\[()[\]]/g, "")
      .replace(/\\(?:text|mathrm|textrm)\s*\{([^{}]*)\}/g, "$1")
      .replace(/\\overline\s*\{([^{}]*)\}/g, "$1")
      // Roots first, so a fraction of roots still has plain braces.
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√$1")
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2")
      .replace(/\\leq?\b/g, "≤")
      .replace(/\\geq?\b/g, "≥")
      .replace(/\\neq?\b/g, "≠")
      .replace(/\^\s*\{?\s*\\circ\s*\}?|\\circ|\\degree/g, "°")
      .replace(/\^\s*\{?2\}?/g, "²")
      .replace(/\^\s*\{?3\}?/g, "³")
      .replace(/\\pi\b/g, "π")
      .replace(/\\angle\b/g, "∠")
      .replace(/\\times\b/g, "×")
      .replace(/\{,\}/g, ",")
      .replace(/\\%/g, "%")
      .replace(/\\[,;:! ]|~/g, " ")
      .replace(/[\\{}]/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

const text = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform(plainText)
    .pipe(z.string().min(1).max(max));

// A model writes null or "" for "none": both are absent.
const absent = (value: unknown) =>
  value === null || (typeof value === "string" && value.trim() === "")
    ? undefined
    : value;
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(absent, schema.optional()).optional();

const label = optional(text(LABEL_MAX));
const num = z.number().min(-MAX_NUMBER).max(MAX_NUMBER);
const positive = num.positive();
const degrees = z.number().positive().lt(360);
const name = text(4);

/** A measured part: how long it is drawn, and what is written beside it. */
const measure = z.object({ length: optional(positive), label });
const angleMark = z.object({ degrees: optional(degrees), label });

// A model writes null for a side or angle it has nothing to say about.
const listOf = <T extends z.ZodType>(item: T) =>
  z.array(z.preprocess((value) => value ?? {}, item));

const triangle = z.object({
  kind: z.literal("triangle"),
  points: z.tuple([name, name, name]),
  // Side i runs from point i to the next one.
  sides: optional(listOf(measure).max(3)),
  // Angle i is at point i.
  angles: optional(listOf(angleMark).max(3)),
  rightAngleAt: optional(name),
  // Sides of equal length, by index; each gets a tick.
  equalSides: optional(z.array(z.number().int().min(0).max(2)).max(3)),
});

export const QUADRILATERALS = [
  "square",
  "rectangle",
  "parallelogram",
  "rhombus",
  "trapezoid",
  "kite",
] as const;

const quadrilateral = z.object({
  kind: z.literal("quadrilateral"),
  shape: z.enum(QUADRILATERALS),
  points: z.tuple([name, name, name, name]),
  // Side i runs from point i to the next one; point A is bottom left, going anticlockwise.
  sides: optional(listOf(measure).max(4)),
  // The angle at point A (parallelogram, rhombus).
  angle: optional(z.number().min(20).max(160)),
  height: optional(measure),
  // AC then BD.
  diagonals: optional(listOf(measure).max(2)),
});

const circle = z.object({
  kind: z.literal("circle"),
  center: label,
  radius: optional(measure),
  diameter: optional(measure),
  sector: optional(angleMark),
  chord: optional(angleMark),
});

const angle = z
  .object({
    kind: z.literal("angle"),
    vertex: name,
    // Arms anticlockwise from the first, which points right.
    arms: z.array(name).min(2).max(5),
    // Angle i lies between arm i and arm i + 1.
    angles: listOf(angleMark).min(1).max(4),
  })
  .refine((f) => f.angles.length === f.arms.length - 1, "one angle between two arms")
  .refine(
    (f) => f.angles.reduce((sum, a) => sum + (a.degrees ?? 0), 0) <= 360,
    "angles over 360 degrees",
  );

export const SOLIDS = [
  "cube",
  "cuboid",
  "prism",
  "cylinder",
  "cone",
  "sphere",
  "pyramid",
] as const;

// cube: side. cuboid: length, width, height. prism (triangular): side and height of the triangle,
// length. pyramid (square): side, height, slant. cylinder and cone: radius or diameter, height,
// slant. sphere: radius or diameter.
const solid = z.object({
  kind: z.literal("solid"),
  shape: z.enum(SOLIDS),
  side: optional(measure),
  length: optional(measure),
  width: optional(measure),
  height: optional(measure),
  radius: optional(measure),
  diameter: optional(measure),
  slant: optional(measure),
});

const range = z
  .tuple([num, num])
  .refine(([low, high]) => high - low > 0, "an empty range");
const point = z.object({ x: num, y: num, label });

const coordinate = z.object({
  kind: z.literal("coordinate"),
  x: range,
  y: range,
  points: optional(z.array(point).max(12)),
  segments: optional(z.array(z.object({ from: point, to: point, label })).max(12)),
  functions: optional(
    z
      .array(
        z.discriminatedUnion("type", [
          z.object({ type: z.literal("linear"), m: num, c: num, label }),
          z.object({
            type: z.literal("quadratic"),
            a: num,
            b: num,
            c: num,
            label,
          }),
        ]),
      )
      .max(3),
  ),
  // The corners of a shaded region.
  shaded: optional(z.array(point).min(3).max(8)),
});

const numberLine = z
  .object({
    kind: z.literal("number_line"),
    min: num,
    max: num,
    step: positive,
    points: optional(
      z.array(z.object({ value: num, label, open: optional(z.boolean()) })).max(8),
    ),
    // An interval with no end on a side goes on past the line.
    intervals: optional(
      z
        .array(
          z.object({
            from: optional(num),
            to: optional(num),
            fromOpen: optional(z.boolean()),
            toOpen: optional(z.boolean()),
          }),
        )
        .max(3),
    ),
  })
  .refine(
    (f) => f.max > f.min && (f.max - f.min) / f.step <= MAX_AXIS_STEPS + 1e-9,
    "too many ticks, or an empty line",
  );

const cell = z.preprocess(
  (value) => (typeof value === "number" ? String(value) : value),
  z
    .string()
    .max(CELL_MAX * 4)
    .transform(plainText)
    .pipe(z.string().max(CELL_MAX)),
);

const table = z
  .object({
    kind: z.literal("table"),
    headers: z.array(cell).min(1).max(6),
    // The prompt asks for at most 10; a few more (a class list of 12) still print well.
    rows: z.array(z.array(cell)).min(1).max(20),
  })
  .refine(
    (f) => f.rows.every((row) => row.length === f.headers.length),
    "a row does not match the headers",
  );

const value = num.min(0);
const series = z
  .array(z.object({ name: label, values: z.array(value).min(1).max(12) }))
  .min(1)
  .max(3);
const sameLength = (count: number, list: { values: number[] }[]) =>
  list.every((s) => s.values.length === count);

const barChart = z
  .object({
    kind: z.literal("bar_chart"),
    categories: z.array(text(LABEL_MAX)).min(1).max(8),
    series,
    xLabel: label,
    yLabel: label,
  })
  .refine((f) => sameLength(f.categories.length, f.series), "series length");

const lineChart = z
  .object({
    kind: z.literal("line_chart"),
    xs: z
      .array(cell.pipe(z.string().min(1).max(LABEL_MAX)))
      .min(2)
      .max(12),
    series,
    xLabel: label,
    yLabel: label,
  })
  .refine((f) => sameLength(f.xs.length, f.series), "series length")
  // Lines are told apart by their dashes and markers: two is what stays readable.
  .refine((f) => f.series.length <= 2, "too many lines");

const pieChart = z
  .object({
    kind: z.literal("pie_chart"),
    slices: z
      .array(z.object({ label: text(LABEL_MAX), value }))
      .min(2)
      .max(8),
    // Written after each value, e.g. "%" or "°".
    unit: optional(text(8)),
    total: optional(positive),
  })
  .refine((f) => f.slices.some((s) => s.value > 0), "every slice is empty");

const shapes = z.discriminatedUnion("kind", [
  triangle,
  quadrilateral,
  circle,
  angle,
  solid,
  coordinate,
  numberLine,
  table,
  barChart,
  pieChart,
  lineChart,
]);

export const figureSchema = shapes.refine(
  (figure) => new TextEncoder().encode(JSON.stringify(figure)).length <= FIGURE_MAX_BYTES,
  "the figure is over the size limit",
);

export type FigureSpec = z.infer<typeof shapes>;
export type FigureKind = FigureSpec["kind"];
export type FigureOf<K extends FigureKind> = Extract<FigureSpec, { kind: K }>;
export type Measure = z.infer<typeof measure>;

const bare = (label: string | undefined, unit: string) => {
  const match = new RegExp(`^(\\d+(?:,\\d+)?)\\s*(?:${unit})?$`).exec(label ?? "");
  return match ? Number(match[1].replace(",", ".")) : undefined;
};

/** The size of an angle: as given, else what a label such as "110°" says. */
export const degreesOf = (mark: { degrees?: number; label?: string } | undefined) => {
  const value = mark?.degrees ?? bare(mark?.label, "°");
  return value !== undefined && value > 0 && value < 360 ? value : undefined;
};

/** The length of a part: as given, else what a label such as "12 cm" says. */
export const lengthOf = (measure: Measure | undefined) => {
  const value = measure?.length ?? bare(measure?.label, "mm|cm|dm|m|km");
  return value !== undefined && value > 0 ? value : undefined;
};

export type ParsedFigure = { ok: true; spec: FigureSpec } | { ok: false; error: string };

export function parseFigure(input: unknown): ParsedFigure {
  const parsed = figureSchema.safeParse(input);
  if (parsed.success) return { ok: true, spec: parsed.data };
  const issue = parsed.error.issues[0];
  return { ok: false, error: `${issue.path.join(".")} ${issue.message}`.trim() };
}

/** A stored figure, or null for none or one that cannot be read. */
export function readFigure(stored: unknown): FigureSpec | null {
  if (stored === null || stored === undefined) return null;
  const parsed = parseFigure(stored);
  return parsed.ok ? parsed.spec : null;
}

/** `{ figure }` for a stored figure that can be read, nothing otherwise. */
export function figureProp(stored: unknown): { figure?: FigureSpec } {
  const figure = readFigure(stored);
  return figure ? { figure } : {};
}
