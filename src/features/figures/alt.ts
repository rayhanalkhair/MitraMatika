// The figure in words, in Indonesian like the question it belongs to. It is the alt text on screen,
// and what the second solve reads in place of the drawing, so it carries every value.
import type { FigureOf, FigureSpec, Measure } from "./spec";

const number = (value: number) => String(value).replace(".", ",");
const list = (parts: (string | undefined)[]) =>
  parts.filter((part): part is string => Boolean(part)).join(", ");

const SHAPES = {
  square: "Persegi",
  rectangle: "Persegi panjang",
  parallelogram: "Jajargenjang",
  rhombus: "Belah ketupat",
  trapezoid: "Trapesium",
  kite: "Layang-layang",
} as const;

const SOLIDS = {
  cube: "Kubus",
  cuboid: "Balok",
  prism: "Prisma segitiga",
  cylinder: "Tabung",
  cone: "Kerucut",
  sphere: "Bola",
  pyramid: "Limas segi empat",
} as const;

/** What a measure says: its label, else its length. */
const said = (measure: Measure | undefined) =>
  measure?.label ?? (measure?.length === undefined ? undefined : number(measure.length));

const named = (name: string, value: string | undefined) =>
  value === undefined ? undefined : `${name} ${value}`;

function sides(points: readonly string[], measures: Measure[] | undefined) {
  return (measures ?? []).map((measure, i) => {
    const value = said(measure);
    return value === undefined
      ? undefined
      : `${points[i]}${points[(i + 1) % points.length]} = ${value}`;
  });
}

function triangle(f: FigureOf<"triangle">) {
  return list([
    `Segitiga ${f.points.join("")}`,
    f.rightAngleAt ? `siku-siku di ${f.rightAngleAt}` : undefined,
    ...sides(f.points, f.sides),
    ...(f.angles ?? []).map((angle, i) => {
      const value =
        angle.label ??
        (angle.degrees === undefined ? undefined : `${number(angle.degrees)}°`);
      return value === undefined ? undefined : `sudut ${f.points[i]} = ${value}`;
    }),
    f.equalSides && f.equalSides.length > 1
      ? `sisi sama panjang: ${f.equalSides.map((i) => `${f.points[i]}${f.points[(i + 1) % 3]}`).join(" dan ")}`
      : undefined,
  ]);
}

function quadrilateral(f: FigureOf<"quadrilateral">) {
  const [a, b, c, d] = f.points;
  const diagonals = [`${a}${c}`, `${b}${d}`];
  return list([
    `${SHAPES[f.shape]} ${f.points.join("")}`,
    ...sides(f.points, f.sides),
    f.angle === undefined ? undefined : `sudut ${a} = ${number(f.angle)}°`,
    named("tinggi", said(f.height)),
    ...(f.diagonals ?? []).map((measure, i) =>
      named(`diagonal ${diagonals[i]}`, said(measure)),
    ),
  ]);
}

function circle(f: FigureOf<"circle">) {
  const angle = (mark: { label?: string; degrees?: number } | undefined) =>
    mark?.label ?? (mark?.degrees === undefined ? undefined : `${number(mark.degrees)}°`);
  return list([
    f.center ? `Lingkaran berpusat di ${f.center}` : "Lingkaran",
    named("jari-jari", said(f.radius)),
    named("diameter", said(f.diameter)),
    f.sector
      ? list(["juring diarsir", named("sudut pusat", angle(f.sector))])
      : undefined,
    f.chord ? list(["ada tali busur", angle(f.chord)]) : undefined,
  ]);
}

function angle(f: FigureOf<"angle">) {
  const parts = f.angles.map((mark, i) => {
    const value =
      mark.label ?? (mark.degrees === undefined ? "?" : `${number(mark.degrees)}°`);
    return `sudut ${f.arms[i]}${f.vertex}${f.arms[i + 1]} = ${value}`;
  });
  return `Sudut di titik ${f.vertex}: ${parts.join(", ")}`;
}

function solid(f: FigureOf<"solid">) {
  const prism = f.shape === "prism";
  return list([
    SOLIDS[f.shape],
    named(prism ? "alas segitiga" : "sisi", said(f.side)),
    named("panjang", said(f.length)),
    named("lebar", said(f.width)),
    named(prism ? "tinggi segitiga" : "tinggi", said(f.height)),
    named("jari-jari", said(f.radius)),
    named("diameter", said(f.diameter)),
    named(f.shape === "cone" ? "garis pelukis" : "tinggi sisi tegak", said(f.slant)),
  ]);
}

const coordinates = (p: { x: number; y: number }) => `(${number(p.x)}, ${number(p.y)})`;

function coordinate(f: FigureOf<"coordinate">) {
  const term = (value: number, suffix: string) =>
    value === 0 ? "" : ` ${value < 0 ? "-" : "+"} ${number(Math.abs(value))}${suffix}`;
  const equation = (fn: NonNullable<typeof f.functions>[number]) =>
    fn.label ??
    (fn.type === "linear"
      ? `y = ${number(fn.m)}x${term(fn.c, "")}`
      : `y = ${number(fn.a)}x²${term(fn.b, "x")}${term(fn.c, "")}`);
  const parts = [
    ...(f.points ?? []).map((p) => `titik ${p.label ?? ""}${coordinates(p)}`),
    ...(f.segments ?? []).map(
      (s) => `ruas garis dari ${coordinates(s.from)} ke ${coordinates(s.to)}`,
    ),
    ...(f.functions ?? []).map((fn) => `grafik ${equation(fn)}`),
    f.shaded ? `daerah diarsir ${f.shaded.map(coordinates).join(", ")}` : undefined,
  ];
  return `Bidang koordinat: ${list(parts) || "kosong"}`;
}

function numberLine(f: FigureOf<"number_line">) {
  const end = (value: number | undefined, open: boolean | undefined) =>
    value === undefined
      ? "tak terbatas"
      : `${number(value)}${open ? " (tidak termasuk)" : ""}`;
  return list([
    `Garis bilangan dari ${number(f.min)} sampai ${number(f.max)}`,
    ...(f.points ?? []).map(
      (p) =>
        `titik ${p.label ? `${p.label} ` : ""}di ${number(p.value)}${p.open ? " (lingkaran kosong)" : ""}`,
    ),
    ...(f.intervals ?? []).map(
      (i) => `daerah dari ${end(i.from, i.fromOpen)} sampai ${end(i.to, i.toOpen)}`,
    ),
  ]);
}

function series(
  names: readonly string[],
  all: readonly { name?: string; values: number[] }[],
) {
  return all
    .map((s, i) => {
      const values = names.map((n, c) => `${n} ${number(s.values[c])}`).join(", ");
      if (all.length === 1) return values;
      return `${s.name ?? `Data ${String(i + 1)}`}: ${values}`;
    })
    .join("; ");
}

function pie(f: FigureOf<"pie_chart">) {
  const unit = f.unit ?? "";
  const after = unit === "%" || unit === "°" || unit === "" ? unit : ` ${unit}`;
  return `Diagram lingkaran: ${f.slices.map((s) => `${s.label} ${number(s.value)}${after}`).join(", ")}`;
}

function describeFigure(figure: FigureSpec): string {
  switch (figure.kind) {
    case "triangle":
      return triangle(figure);
    case "quadrilateral":
      return quadrilateral(figure);
    case "circle":
      return circle(figure);
    case "angle":
      return angle(figure);
    case "solid":
      return solid(figure);
    case "coordinate":
      return coordinate(figure);
    case "number_line":
      return numberLine(figure);
    case "table":
      return `Tabel: ${[figure.headers, ...figure.rows].map((row) => row.join(" | ")).join("; ")}`;
    case "bar_chart":
      return `Diagram batang${figure.yLabel ? ` (${figure.yLabel})` : ""}: ${series(figure.categories, figure.series)}`;
    case "pie_chart":
      return pie(figure);
    case "line_chart":
      return `Diagram garis${figure.yLabel ? ` (${figure.yLabel})` : ""}: ${series(figure.xs, figure.series)}`;
  }
}

export const figureAlt = (figure: FigureSpec): string => `${describeFigure(figure)}.`;
