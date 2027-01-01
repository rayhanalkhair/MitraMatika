// Real PDFs of papers and keys with answer rules: the added sentences stay inside their column,
// cover nothing, and a question stays on one page with its answer line.
import { beforeAll, describe, expect, it } from "vitest";
import {
  essayVersion,
  ruledSnapshot,
  shortVersion,
  snapshot,
  template,
} from "../../test-support";
import { buildDocumentModel, type ExportVersion } from "../document-model";
import { MARGIN_PT, PAGE_PT } from "./context";
import { loadPdfFonts } from "./fonts";
import { readPages, renderForTest, type PdfPage, type TextItem } from "./test-pdf";

beforeAll(loadPdfFonts);

const SLOW = 90_000;

const SHEETS = (["A4", "F4"] as const).flatMap((paperSize) =>
  (["times", "arial"] as const).map((font) => [paperSize, font] as const),
);

const inReadingOrder = (items: TextItem[]) =>
  [...items].sort((a, b) => b.y - a.y || a.x - b.x);
const joined = (items: TextItem[]) =>
  inReadingOrder(items)
    .map((item) => item.text)
    .join(" ")
    .replace(/\s+/g, " ");

/** Pairs of texts drawn over each other. */
function overlaps(page: PdfPage): string[] {
  const found: string[] = [];
  page.items.forEach((a, i) => {
    for (const b of page.items.slice(i + 1)) {
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      if (Math.abs(a.y - b.y) < 7 && across > 0.5) found.push(`${a.text} / ${b.text}`);
    }
  });
  return found;
}

function expectInsideMargins(page: PdfPage) {
  for (const item of page.items) {
    expect(item.x, item.text).toBeGreaterThanOrEqual(MARGIN_PT.left - 0.5);
    expect(item.x + item.width, item.text).toBeLessThanOrEqual(
      page.width - MARGIN_PT.right + 0.5,
    );
    expect(item.y, item.text).toBeGreaterThan(0);
  }
  expect(overlaps(page)).toEqual([]);
}

const LONG_UNIT = "sentimeter kubik per sentimeter persegi";
const LONGEST = `Boleh selisih sampai 123456789,25. Satuan wajib ditulis: ${LONG_UNIT}.`;

describe.each(SHEETS)("answer rules on %s in %s", (paperSize, font) => {
  const sheet = { ...template, paperSize, font };

  it(
    "wraps the longest key sentence inside the answer column, above the next row",
    async () => {
      const doc = buildDocumentModel(
        snapshot(
          {},
          {
            i1: shortVersion("Berapa jaraknya?", {
              answerDisplayMd: "123.456.789,25 sentimeter dari titik pusat lingkaran",
              accepted: ["1.234.567,8925 meter"],
              unit: LONG_UNIT,
              answerRules: {
                exactness: { kind: "tolerance", amount: "123456789.25" },
                unit: "required",
              },
            }),
          },
        ),
        sheet,
      );
      const { bytes, ctx } = await renderForTest(doc, "key");
      expect(ctx.warnings).toEqual([]);
      const pages = await readPages(bytes);
      expect(pages).toHaveLength(1);
      expectInsideMargins(pages[0]);

      const content = PAGE_PT[paperSize][0] - MARGIN_PT.left - MARGIN_PT.right;
      const table = content * 0.7;
      const left = MARGIN_PT.left + (content - table) / 2 + table * 0.25;
      const right = left + table * 0.4;
      const [heading] = pages[0].items.filter((item) => item.text === "Jawaban");
      const next = pages[0].items.find(
        (item) => item.text === "2" && item.x < left && item.y < heading.y,
      )!;
      const cell = pages[0].items.filter(
        (item) =>
          item.x >= left &&
          item.x + item.width <= right &&
          item.y < heading.y &&
          item.y > next.y,
      );
      expect(joined(cell)).toContain("1.234.567,8925 meter");
      expect(joined(cell)).toContain(LONGEST);
    },
    SLOW,
  );

  it(
    "prints every kind of rule on the key and the paper within the margins",
    async () => {
      const doc = buildDocumentModel(ruledSnapshot(), sheet);
      const key = await readPages((await renderForTest(doc, "key")).bytes);
      key.forEach(expectInsideMargins);
      const keyText = key.map((page) => joined(page.items)).join(" ");
      expect(keyText).toContain(
        "Dibulatkan ke satuan terdekat. Satuan wajib ditulis: cm².",
      );
      expect(keyText).toContain("Jawaban harus tepat.");

      const paper = await readPages((await renderForTest(doc, "paper")).bytes);
      paper.forEach(expectInsideMargins);
      const text = paper.map((page) => joined(page.items)).join(" ");
      expect(text).toMatch(
        /Berapa panjang diagonalnya\? Bulatkan sampai 2 desimal\. Jawaban: \.+ \(tulis satuannya\)/,
      );
      expect(text).toMatch(/Hitung kelilingnya\. Cara: Jawaban: \.+ m /);
      expect(text).toMatch(/Hitung luas lingkaran itu\. Bulatkan ke satuan terdekat\./);
    },
    SLOW,
  );

  it(
    "keeps the rounding line and the answer line on the page of their question",
    async () => {
      const count = 24;
      const versions: Record<string, ExportVersion> = {};
      const ids = Array.from({ length: count }, (_, i) => `n${String(i)}`);
      ids.forEach((id, index) => {
        const overrides = {
          unit: "cm",
          answerRules: {
            exactness: { kind: "round", places: 2 },
            unit: "required",
          },
        } as const;
        const stem = `Soal ${id} tentang panjang sisi.`;
        versions[id] =
          index % 3 === 2
            ? essayVersion(stem, overrides)
            : shortVersion(stem, { ...overrides, hitungan: index % 3 === 1 });
      });
      const base = snapshot();
      const doc = buildDocumentModel(
        snapshot({
          sections: [
            {
              ...base.sections[0],
              items: ids.map((id) => ({
                ...base.sections[0].items[0],
                itemId: id,
                questionId: `q-${id}`,
                versionId: id,
              })),
            },
          ],
          versions: new Map(Object.entries(versions)),
        }),
        sheet,
      );
      const pages = await readPages((await renderForTest(doc, "paper")).bytes);
      expect(pages.length).toBeGreaterThan(1);
      pages.forEach(expectInsideMargins);
      const texts = pages.map((page) => joined(page.items));
      const perPage = (pattern: RegExp) =>
        texts.map((text) => text.match(pattern)?.length ?? 0);
      expect(perPage(/Bulatkan sampai 2 desimal\./g)).toEqual(perPage(/Soal n\d+ /g));
      texts.forEach((text) => {
        for (const part of text.split(/Soal n/).slice(1)) {
          const isEssay = Number.parseInt(part, 10) % 3 === 2;
          expect(part.includes("(tulis satuannya)"), part).toBe(!isEssay);
        }
      });
    },
    SLOW,
  );
});
