// Figures on paper: the document model carries each question's figure, and the PDF draws it with
// the fonts it embeds.
import { describe, expect, it } from "vitest";
import { FIGURE_SAMPLES } from "@/features/figures/samples";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import { snapshot, template, version } from "../test-support";
import { buildDocumentModel, type ExportDocument } from "./document-model";
import { readPages, renderForTest } from "./pdf/test-pdf";

export const figureOf = (input: unknown): FigureSpec => {
  const parsed = parseFigure(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.spec;
};

/** The standard five items, the first ones carrying the given figures. */
const withFigures = (
  figures: FigureSpec[],
  overrides: Partial<typeof template> = {},
): ExportDocument => {
  const base = snapshot();
  const versions = new Map(base.versions);
  figures.forEach((figure, index) => {
    const n = String(index + 1);
    versions.set(`v-i${n}`, version(`Perhatikan gambar ${n}.`, "A", { figure }));
  });
  return buildDocumentModel(snapshot({ versions }), { ...template, ...overrides });
};

const items = (doc: ExportDocument) => doc.sections.flatMap((s) => s.items);
const textOf = async (doc: ExportDocument, kind: "paper" | "solutions" | "key") =>
  (await readPages((await renderForTest(doc, kind)).bytes)).map((p) => p.text);

describe("figures in the document model", () => {
  it("lays each figure out once, with its description", () => {
    const doc = withFigures([
      figureOf(FIGURE_SAMPLES.triangle),
      figureOf(FIGURE_SAMPLES.table),
    ]);
    const [first, second, third] = items(doc);
    expect(first.figure?.type).toBe("scene");
    expect(first.figure?.alt).toContain("Segitiga ABC");
    expect(second.figure?.type).toBe("table");
    expect(third).not.toHaveProperty("figure");
  });
});

describe("figures in the PDF", () => {
  it.each(["paper", "solutions"] as const)(
    "draws the labels and the table in the %s, on the page of their question",
    async (kind) => {
      const pages = await textOf(
        withFigures([figureOf(FIGURE_SAMPLES.triangle), figureOf(FIGURE_SAMPLES.table)]),
        kind,
      );
      const page = pages.find((text) => text.includes("Perhatikan gambar 1."));
      expect(page).toContain("6 cm");
      expect(page).toContain("8 cm");
      expect(pages.join(" ")).toContain("Banyak siswa");
    },
    60_000,
  );

  it("leaves the key without figures", async () => {
    const pages = await textOf(withFigures([figureOf(FIGURE_SAMPLES.table)]), "key");
    expect(pages.join(" ")).not.toContain("Banyak siswa");
  }, 60_000);

  it.each(["times", "arial"] as const)(
    "prints the maths characters of a label (%s)",
    async (font) => {
      const figure = figureOf({
        kind: "triangle",
        points: ["A", "B", "C"],
        sides: [{ label: "√2 m²" }, { label: "3π × t³" }, { label: "∠B = 90°" }],
      });
      const [page] = await textOf(withFigures([figure], { font }), "paper");
      for (const text of ["√2 m²", "3π × t³", "∠", "90°"]) {
        expect(page, text).toContain(text);
      }
    },
    60_000,
  );

  it("renders every figure kind", async () => {
    const all = Object.values(FIGURE_SAMPLES).map(figureOf);
    for (let from = 0; from < all.length; from += 5) {
      const { ctx } = await renderForTest(
        withFigures(all.slice(from, from + 5)),
        "paper",
      );
      expect(ctx.warnings).toEqual([]);
    }
  }, 120_000);
});
