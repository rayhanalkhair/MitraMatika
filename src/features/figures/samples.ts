// One figure of every kind and solid shape, shared by the tests (the layouts, the checks and the
// renderer must handle all of them).
export const FIGURE_SAMPLES = {
  triangle: {
    kind: "triangle",
    points: ["A", "B", "C"],
    sides: [{ length: 6, label: "6 cm" }, { length: 8, label: "8 cm" }, { label: "x" }],
    rightAngleAt: "B",
  },
  isosceles: {
    kind: "triangle",
    points: ["P", "Q", "R"],
    angles: [{ degrees: 70, label: "70°" }, { degrees: 70 }, { label: "?" }],
    equalSides: [1, 2],
  },
  square: {
    kind: "quadrilateral",
    shape: "square",
    points: ["A", "B", "C", "D"],
    sides: [{ length: 7, label: "7 cm" }],
  },
  rectangle: {
    kind: "quadrilateral",
    shape: "rectangle",
    points: ["K", "L", "M", "N"],
    sides: [
      { length: 12, label: "12 m" },
      { length: 5, label: "5 m" },
    ],
    diagonals: [{ label: "13 m" }],
  },
  trapezoid: {
    kind: "quadrilateral",
    shape: "trapezoid",
    points: ["A", "B", "C", "D"],
    sides: [{ length: 14, label: "14 cm" }, {}, { length: 8, label: "8 cm" }],
    height: { length: 4, label: "4 cm" },
  },
  parallelogram: {
    kind: "quadrilateral",
    shape: "parallelogram",
    points: ["A", "B", "C", "D"],
    sides: [
      { length: 10, label: "10 cm" },
      { length: 6, label: "6 cm" },
    ],
    angle: 60,
    height: { label: "t" },
  },
  rhombus: {
    kind: "quadrilateral",
    shape: "rhombus",
    points: ["A", "B", "C", "D"],
    diagonals: [
      { length: 16, label: "16 cm" },
      { length: 12, label: "12 cm" },
    ],
  },
  kite: {
    kind: "quadrilateral",
    shape: "kite",
    points: ["A", "B", "C", "D"],
    diagonals: [
      { length: 10, label: "10 cm" },
      { length: 18, label: "18 cm" },
    ],
  },
  circle: {
    kind: "circle",
    center: "O",
    radius: { label: "14 cm" },
  },
  sector: {
    kind: "circle",
    center: "O",
    radius: { label: "21 cm" },
    sector: { degrees: 120, label: "120°" },
  },
  chord: {
    kind: "circle",
    center: "O",
    diameter: { label: "20 cm" },
    chord: { degrees: 80, label: "tali busur" },
  },
  angle: {
    kind: "angle",
    vertex: "O",
    arms: ["A", "B", "C"],
    angles: [
      { degrees: 110, label: "110°" },
      { degrees: 70, label: "x°" },
    ],
  },
  cube: { kind: "solid", shape: "cube", side: { label: "5 cm" } },
  cuboid: {
    kind: "solid",
    shape: "cuboid",
    length: { length: 10, label: "10 cm" },
    width: { length: 4, label: "4 cm" },
    height: { length: 6, label: "6 cm" },
  },
  prism: {
    kind: "solid",
    shape: "prism",
    side: { length: 6, label: "6 cm" },
    height: { length: 8, label: "8 cm" },
    length: { length: 15, label: "15 cm" },
  },
  pyramid: {
    kind: "solid",
    shape: "pyramid",
    side: { length: 10, label: "10 cm" },
    height: { length: 12, label: "12 cm" },
    slant: { label: "13 cm" },
  },
  cylinder: {
    kind: "solid",
    shape: "cylinder",
    radius: { length: 7, label: "7 cm" },
    height: { length: 10, label: "10 cm" },
  },
  cone: {
    kind: "solid",
    shape: "cone",
    radius: { length: 6, label: "6 cm" },
    height: { length: 8, label: "8 cm" },
    slant: { label: "10 cm" },
  },
  sphere: { kind: "solid", shape: "sphere", radius: { label: "21 cm" } },
  coordinate: {
    kind: "coordinate",
    x: [-5, 5],
    y: [-4, 6],
    points: [
      { x: -2, y: 1, label: "A" },
      { x: 3, y: 5, label: "B" },
    ],
    segments: [{ from: { x: -2, y: 1 }, to: { x: 3, y: 5 } }],
    functions: [
      { type: "linear", m: -1, c: 2, label: "y = -x + 2" },
      { type: "quadratic", a: 1, b: 0, c: -3 },
    ],
  },
  shaded: {
    kind: "coordinate",
    x: [0, 10],
    y: [0, 8],
    shaded: [
      { x: 0, y: 0 },
      { x: 6, y: 0 },
      { x: 0, y: 6 },
    ],
  },
  number_line: {
    kind: "number_line",
    min: -4,
    max: 6,
    step: 1,
    points: [{ value: -2, label: "p" }, { value: 6 }],
    intervals: [{ from: 1, to: 4, fromOpen: true }],
  },
  table: {
    kind: "table",
    headers: ["Nilai", "6", "7", "8"],
    rows: [["Banyak siswa", "4", "9", "7"]],
  },
  bar_chart: {
    kind: "bar_chart",
    categories: ["Senin", "Selasa", "Rabu", "Kamis"],
    series: [{ values: [12, 18, 9, 15] }],
    yLabel: "Buku",
  },
  grouped_bars: {
    kind: "bar_chart",
    categories: ["7A", "7B", "7C"],
    series: [
      { name: "Putra", values: [14, 16, 12] },
      { name: "Putri", values: [18, 15, 20] },
    ],
  },
  pie_chart: {
    kind: "pie_chart",
    unit: "%",
    slices: [
      { label: "Jalan kaki", value: 35 },
      { label: "Sepeda", value: 25 },
      { label: "Motor", value: 30 },
      { label: "Bus", value: 10 },
    ],
  },
  line_chart: {
    kind: "line_chart",
    xs: ["Jan", "Feb", "Mar", "Apr", "Mei"],
    series: [
      { name: "Toko A", values: [20, 24, 22, 30, 28] },
      { name: "Toko B", values: [15, 18, 25, 23, 31] },
    ],
    yLabel: "Juta rupiah",
  },
} as const;
