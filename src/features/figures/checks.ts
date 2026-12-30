// What a figure must agree with: the question it belongs to, and itself. A figure that fails is
// never saved: its question counts as failing the structural checks.
import {
  degreesOf,
  lengthOf,
  type FigureOf,
  type FigureSpec,
  type Measure,
} from "./spec";

const NUMBER = /\d+(?:[.,]\d+)*/g;

// Every way a written number can be read: "1.000" is a thousand to a teacher and one to a machine,
// "2,5" and "2.5" are the same.
function readings(written: string): number[] {
  return [
    Number(written.replace(/\./g, "").replace(",", ".")),
    Number(written.replace(/,/g, ".")),
  ].filter(Number.isFinite);
}

const numbersIn = (text: string) => text.match(NUMBER) ?? [];

const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

// Lengths in a question are often rounded.
const about = (a: number, b: number) =>
  Math.abs(a - b) <= 0.01 * Math.max(Math.abs(a), Math.abs(b));

/** The labels beside the measured parts of a geometry figure; point names are not measures. */
function measuresOf(figure: FigureSpec): Measure[] {
  switch (figure.kind) {
    case "triangle":
      return [...(figure.sides ?? []), ...(figure.angles ?? [])];
    case "quadrilateral":
      return [
        ...(figure.sides ?? []),
        ...(figure.diagonals ?? []),
        ...(figure.height ? [figure.height] : []),
      ];
    case "circle":
      return [figure.radius, figure.diameter, figure.sector, figure.chord].filter(
        (m) => m !== undefined,
      );
    case "angle":
      return figure.angles;
    case "solid":
      return [
        figure.side,
        figure.length,
        figure.width,
        figure.height,
        figure.radius,
        figure.diameter,
        figure.slant,
      ].filter((m) => m !== undefined);
    // A chart, a table, a plane and a number line carry their own data: the question asks about
    // what they show, so the stem need not repeat it.
    default:
      return [];
  }
}

// The question's text with LaTeX's decimal comma and thousands space written plainly.
const readable = (text: string) =>
  text.replace(/\{,\}/g, ",").replace(/(\d)\\[,;:! ]\s*(?=\d{3})/g, "$1");

// The words of a formula without its marks: "$9\\,\\text{m}$" is "9 m".
const plainSpaces = (text: string) =>
  text
    .replace(/\\(?:text|mathrm)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\[,;:! ]|~/g, " ")
    .replace(/\$/g, "");

// Angles a question gives in words.
const SPOKEN: readonly [RegExp, number][] = [
  [/siku-siku|tegak lurus|berpenyiku/i, 90],
  [/berpelurus|garis lurus/i, 180],
];

// Every number written beside a measure must be one the question names.
function unknownNumbers(figure: FigureSpec, source: readonly string[]): string[] {
  const text = source.map(readable).join("\n");
  const known = numbersIn(text).flatMap(readings);
  const spoken = SPOKEN.filter(([words]) => words.test(text)).map(([, value]) => value);
  const unknown = measuresOf(figure).flatMap((measure) => {
    const label = measure.label ?? "";
    const allowed = label.includes("°") ? [...known, ...spoken] : known;
    return numbersIn(label).filter(
      (written) => !readings(written).some((n) => allowed.some((k) => close(n, k))),
    );
  });
  return [...new Set(unknown)].map(
    (written) => `Angka ${written} pada gambar tidak ada di soal.`,
  );
}

// A label that is a bare angle must say the angle that is drawn.
function anglesAgree(figure: FigureSpec): string[] {
  return measuresOf(figure).flatMap((measure) => {
    const drawn = "degrees" in measure ? measure.degrees : undefined;
    const written = /^(\d+(?:,\d+)?)\s*°$/.exec(measure.label ?? "");
    if (typeof drawn !== "number" || !written) return [];
    return close(Number(written[1].replace(",", ".")), drawn)
      ? []
      : [`Label "${written[0]}" tidak sesuai dengan sudut yang digambar.`];
  });
}

// A label that is a bare length ("14 cm") must say the length that is drawn.
function labelsAgree(figure: FigureSpec): string[] {
  return measuresOf(figure).flatMap((measure) => {
    if (!("length" in measure) || measure.length === undefined) return [];
    const label = measure.label ?? "";
    const bare = /^(\d+(?:[.,]\d+)*)\s*(?:mm|cm|dm|m|km)?$/.exec(label);
    if (!bare) return [];
    const length = measure.length;
    return readings(bare[1]).some((n) => close(n, length))
      ? []
      : [`Label "${label}" tidak sesuai dengan panjang yang digambar.`];
  });
}

const UNIT = /^\d+(?:[.,]\d+)*\s*(mm|cm|dm|m|km)$/;

// The sizes to compare: as drawn, else as the label says (the same reading the drawing uses).
// Labels in different units cannot be compared by their numbers.
function sizesOf(measures: readonly (Measure | undefined)[]) {
  const units = new Set(measures.flatMap((m) => UNIT.exec(m?.label ?? "")?.[1] ?? []));
  return measures.map((m) => (units.size > 1 ? m?.length : lengthOf(m)));
}

// An angle's size: as drawn, else a label in degrees. A bare "1" may only number the angle.
const angleOf = (mark: { degrees?: number; label?: string } | undefined) =>
  mark?.degrees ?? (mark?.label?.includes("°") ? degreesOf(mark) : undefined);

const lengthsOf = (measures: Measure[] | undefined, count: number) =>
  sizesOf(Array.from({ length: count }, (_, i) => measures?.[i]));

// Sides that must be equal, when both lengths are given.
function unequal(
  lengths: (number | undefined)[],
  pairs: readonly (readonly [number, number])[],
): boolean {
  return pairs.some(([i, j]) => {
    const [a, b] = [lengths[i], lengths[j]];
    return a !== undefined && b !== undefined && !close(a, b);
  });
}

function triangle(figure: FigureOf<"triangle">): string[] {
  const findings: string[] = [];
  const sides = lengthsOf(figure.sides, 3);
  const angles = [0, 1, 2].map((i) => angleOf(figure.angles?.[i]));
  const right = figure.rightAngleAt ? figure.points.indexOf(figure.rightAngleAt) : -1;

  if (figure.rightAngleAt && right < 0) {
    findings.push("Sudut siku-siku berada di titik yang tidak ada.");
  }
  if (right >= 0) {
    const given = angles[right];
    if (given !== undefined && !close(given, 90)) {
      findings.push("Sudut siku-siku harus 90°.");
    }
    angles[right] = 90;
    // The longest side is the one after the next point: it does not touch the right angle.
    const hypotenuse = sides[(right + 1) % 3];
    const legs = [sides[right], sides[(right + 2) % 3]];
    const [a, b] = legs;
    if (hypotenuse !== undefined && a !== undefined && b !== undefined) {
      if (!about(a * a + b * b, hypotenuse * hypotenuse)) {
        findings.push("Panjang sisi tidak memenuhi teorema Pythagoras.");
      }
    } else if (
      hypotenuse !== undefined &&
      legs.some((leg) => leg !== undefined && leg >= hypotenuse)
    ) {
      findings.push("Sisi miring harus sisi terpanjang.");
    }
  }

  const [ab, bc, ca] = sides;
  if (ab !== undefined && bc !== undefined && ca !== undefined) {
    if (ab + bc <= ca || bc + ca <= ab || ca + ab <= bc) {
      findings.push("Panjang sisi tidak membentuk segitiga.");
    }
  }

  const known = angles.filter((a) => a !== undefined);
  const sum = known.reduce((total, a) => total + a, 0);
  if ((known.length === 3 && !about(sum, 180)) || (known.length < 3 && sum >= 180)) {
    findings.push("Jumlah sudut segitiga harus 180°.");
  }

  const equal = figure.equalSides ?? [];
  if (
    unequal(
      sides,
      equal.slice(1).map((side) => [equal[0], side] as const),
    )
  ) {
    findings.push("Sisi yang ditandai sama panjang berbeda panjangnya.");
  }
  return findings;
}

// "Sisi miringnya 9 m", "hipotenusa pada atap itu berukuran 9 m": the hypotenuse with its own
// length. Words that lead to another side, or a second size after it, mean the number is not its.
const HYPOTENUSE =
  /(?:sisi\s+(?:miring|terpanjang)|hipotenusa)(?:(?!\b(?:dan|dengan|jika|bila|yang|kaki|alas|tinggi|siku|sedangkan|sementara))[^.;?!\d]){0,60}?(\d+(?:[.,]\d+)*)(?![\d]|[.,]\d)(?!\s*(?:mm|cm|dm|km|m)?\s*(?:dan|×|x|:)\s*\d)/i;

// The length the question gives the hypotenuse must be the one drawn opposite the right angle.
function hypotenuseAgrees(figure: FigureSpec, source: readonly string[]): string[] {
  if (figure.kind !== "triangle" || !figure.rightAngleAt) return [];
  const right = figure.points.indexOf(figure.rightAngleAt);
  const plain = source.map((text) => readable(plainSpaces(text))).join("\n");
  const named = HYPOTENUSE.exec(plain)?.[1];
  if (right < 0 || named === undefined) return [];
  const sides = [0, 1, 2].map((i) => numbersIn(figure.sides?.[i]?.label ?? ""));
  const says = (side: string[]) =>
    side.some((n) => readings(n).some((a) => readings(named).some((b) => close(a, b))));
  const opposite = sides[(right + 1) % 3];
  if (says(opposite)) return [];
  const onLeg = says(sides[right]) || says(sides[(right + 2) % 3]);
  return onLeg || opposite.length > 0
    ? ["Panjang sisi miring pada gambar tidak sesuai dengan soal."]
    : [];
}

const EQUAL_SIDES = {
  square: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  rhombus: [
    [0, 1],
    [0, 2],
    [0, 3],
    [1, 2],
    [1, 3],
    [2, 3],
  ],
  rectangle: [
    [0, 2],
    [1, 3],
  ],
  parallelogram: [
    [0, 2],
    [1, 3],
  ],
  // AB = BC and CD = DA: the axis of symmetry is BD.
  kite: [
    [0, 1],
    [2, 3],
  ],
  trapezoid: [],
} as const;

function quadrilateral(figure: FigureOf<"quadrilateral">): string[] {
  const sides = lengthsOf(figure.sides, 4);
  const findings = unequal(sides, EQUAL_SIDES[figure.shape])
    ? ["Panjang sisi tidak sesuai dengan jenis bangun."]
    : [];
  // A height cannot be longer than the slanted side it stands beside.
  const at =
    figure.shape === "parallelogram" ? [1, 3] : figure.shape === "rhombus" ? [0] : [];
  const slanted = at.map((i) => figure.sides?.[i]).find((side) => lengthOf(side));
  const [height, slant] = sizesOf([figure.height, slanted]);
  if (height !== undefined && slant !== undefined && height > slant * 1.001) {
    findings.push("Tinggi lebih panjang daripada sisi miringnya.");
  }
  return findings;
}

function circle(figure: FigureOf<"circle">): string[] {
  const [radius, diameter] = sizesOf([figure.radius, figure.diameter]);
  return radius !== undefined && diameter !== undefined && !about(2 * radius, diameter)
    ? ["Diameter harus dua kali jari-jari."]
    : [];
}

function pie(figure: FigureOf<"pie_chart">): string[] {
  const sum = figure.slices.reduce((total, slice) => total + slice.value, 0);
  const whole =
    figure.total ?? (figure.unit === "%" ? 100 : figure.unit === "°" ? 360 : undefined);
  return whole !== undefined && !about(sum, whole)
    ? ["Jumlah bagian diagram lingkaran tidak sesuai dengan totalnya."]
    : [];
}

function outside(figure: FigureOf<"coordinate">): string[] {
  const [x0, x1] = figure.x;
  const [y0, y1] = figure.y;
  const points = [
    ...(figure.points ?? []),
    ...(figure.segments ?? []).flatMap((s) => [s.from, s.to]),
    ...(figure.shaded ?? []),
  ];
  return points.some((p) => p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1)
    ? ["Ada titik di luar bidang koordinat."]
    : [];
}

function offLine(figure: FigureOf<"number_line">): string[] {
  const values = [
    ...(figure.points ?? []).map((p) => p.value),
    ...(figure.intervals ?? []).flatMap((i) => [i.from, i.to]),
  ];
  return values.some((v) => v !== undefined && (v < figure.min || v > figure.max))
    ? ["Ada tanda di luar garis bilangan."]
    : [];
}

// Among several angles, one without a size could be drawn as any of them.
function angles(figure: FigureOf<"angle">): string[] {
  return figure.angles.length > 1 && figure.angles.some((a) => degreesOf(a) === undefined)
    ? ["Besar setiap sudut pada gambar harus diisi."]
    : [];
}

function shapeRules(figure: FigureSpec): string[] {
  switch (figure.kind) {
    case "triangle":
      return triangle(figure);
    case "quadrilateral":
      return quadrilateral(figure);
    case "circle":
      return circle(figure);
    case "angle":
      return angles(figure);
    case "pie_chart":
      return pie(figure);
    case "coordinate":
      return outside(figure);
    case "number_line":
      return offLine(figure);
    default:
      return [];
  }
}

/**
 * What is wrong with a figure, in words for the check details; empty when nothing is.
 * `source` is the question's own text: the stem, the answer and the claims.
 */
export function checkFigure(figure: FigureSpec, source: readonly string[]): string[] {
  return [
    ...shapeRules(figure),
    ...labelsAgree(figure),
    ...anglesAgree(figure),
    ...unknownNumbers(figure, source),
    ...hypotenuseAgrees(figure, source),
  ];
}
