// Figures on paper: the document model carries each question's figure, and the PDF draws it with
// the fonts it embeds.
import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { FIGURE_SAMPLES } from "@/features/figures/samples";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import { snapshot, template, version } from "../test-support";
import { buildDocumentModel, type ExportDocument } from "./document-model";
import { renderDocxDocument } from "./render-docx";
import { renderHtml } from "./render-html";
import { readPages, renderForTest } from "./pdf/test-pdf";

const rasteriser = vi.hoisted(() => ({ broken: false }));
vi.mock("./figure-png", async (original) => {
  const actual = await original<typeof import("./figure-png")>();
  return {
    ...actual,
    figurePng: (...args: Parameters<typeof actual.figurePng>) =>
      rasteriser.broken
        ? Promise.reject(new Error("no native binary"))
        : actual.figurePng(...args),
  };
});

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

async function word(doc: ExportDocument, kind: "paper" | "solutions" | "key") {
  const { bytes, warnings } = await renderDocxDocument(doc, kind, doc.page);
  const zip = await JSZip.loadAsync(bytes);
  const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
  const media = Object.keys(zip.files).filter((name) => /^word\/media\/./.test(name));
  return { xml, media, warnings };
}

describe("figures in Word", () => {
  const figures = [figureOf(FIGURE_SAMPLES.triangle), figureOf(FIGURE_SAMPLES.table)];

  it.each(["paper", "solutions"] as const)(
    "embeds the drawing as a picture with its description, and a real table (%s)",
    async (kind) => {
      const { xml, media, warnings } = await word(withFigures(figures), kind);
      expect(media).toHaveLength(1);
      expect(media[0]).toMatch(/\.png$/);
      expect(xml).toMatch(/<wp:docPr [^>]*descr="Segitiga ABC[^"]*"/);
      expect(xml).toContain("Banyak siswa");
      expect(warnings).toEqual([]);
    },
    60_000,
  );

  it("leaves the key without figures", async () => {
    const { xml, media } = await word(withFigures(figures), "key");
    expect(media).toEqual([]);
    expect(xml).not.toContain("Banyak siswa");
  });

  it("points at the PDF, and says so, when the picture cannot be made", async () => {
    rasteriser.broken = true;
    try {
      const { xml, media, warnings } = await word(withFigures(figures), "paper");
      expect(media).toEqual([]);
      expect(xml).toContain("Gambar tersedia di PDF.");
      expect(xml).toContain("Banyak siswa");
      expect(warnings).toEqual([
        { code: "figureOmitted", where: { part: "stem", number: 1 } },
      ]);
    } finally {
      rasteriser.broken = false;
    }
  });
});

describe("figures in the HTML preview", () => {
  const figures = [figureOf(FIGURE_SAMPLES.triangle), figureOf(FIGURE_SAMPLES.table)];
  const html = (doc: ExportDocument, kind: "paper" | "solutions" | "key") =>
    renderHtml(doc, kind, doc.page);

  it.each(["paper", "solutions"] as const)(
    "draws inline, with the description, and a real table (%s)",
    (kind) => {
      const page = html(withFigures(figures), kind);
      expect(page).toMatch(/<svg [^>]*role="img" aria-label="Segitiga ABC[^"]*"/);
      expect(page).toContain(">6 cm</text>");
      expect(page).toMatch(/<table class="figure-table" aria-label="Tabel: [^"]*">/);
      expect(page).toContain("<td>Banyak siswa</td>");
      // Still one self-contained string.
      expect(page).not.toContain("http://");
    },
  );

  it("leaves the key without figures", () => {
    const page = html(withFigures(figures), "key");
    expect(page).not.toContain("<svg");
    expect(page).not.toContain("Banyak siswa");
  });

  it("escapes what a figure says", () => {
    const table = figureOf({
      kind: "table",
      headers: ["<b>x</b>"],
      rows: [['"&\u0027']],
    });
    const page = html(withFigures([table]), "paper");
    expect(page).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(page).not.toContain("<b>x</b>");
  });
});

describe("tables in Word", () => {
  // Word merges tables that touch: a figure table must not run into the options or ticks.
  it("keeps a figure table apart from the table after it", async () => {
    const base = snapshot();
    const versions = new Map(base.versions);
    versions.set(
      "v-i1",
      version("Perhatikan tabel.", "A", {
        figure: figureOf(FIGURE_SAMPLES.table),
        options: (["A", "B", "C", "D"] as const).map((label, i) => ({
          label,
          textMd: String(i),
        })),
      }),
    );
    const { xml } = await word(
      buildDocumentModel(snapshot({ versions }), template),
      "paper",
    );
    expect(xml).not.toContain("</w:tbl><w:tbl>");
  });
});
