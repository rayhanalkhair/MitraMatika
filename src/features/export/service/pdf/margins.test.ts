// Real PDFs: a long question of any type wraps inside the page margins.
import { beforeAll, describe, expect, it } from "vitest";
import {
  complexVersion,
  essayVersion,
  matchingVersion,
  shortVersion,
  snapshot,
  template,
  twoTierVersion,
  version,
} from "../../test-support";
import { buildDocumentModel, type ExportVersion } from "../document-model";
import { MARGIN_PT, PAGE_PT } from "./context";
import { loadPdfFonts } from "./fonts";
import { readPages, renderForTest } from "./test-pdf";

beforeAll(loadPdfFonts);

const STEM =
  "Sebidang tanah berbentuk persegi panjang 30 m kali 40 m. Kirana berjalan lurus sepanjang " +
  "diagonalnya pulang-pergi, lalu sekali lagi mengelilingi tanah itu. Jarak yang ditempuh ... m.";

const TYPES: [string, ExportVersion][] = [
  ["pilihan ganda", version(STEM)],
  ["isian singkat", shortVersion(STEM)],
  [
    "PG kompleks",
    complexVersion(STEM, "true_false", [
      [STEM, true],
      ["Jaraknya 100 m.", false],
      ["Jaraknya 240 m.", true],
    ]),
  ],
  [
    "menjodohkan",
    matchingVersion(
      STEM,
      [
        ["Diagonal", "A"],
        ["Keliling", "B"],
        ["Luas", "C"],
      ],
      ["50 m", "140 m", "1.200 m²", "70 m"],
    ),
  ],
  ["uraian", essayVersion(STEM)],
  ["pilihan ganda beralasan", twoTierVersion(STEM, "A", "B")],
];

describe.each(["A4", "F4"] as const)("the right margin on %s", (paperSize) => {
  it.each(TYPES)(
    "holds for a long %s",
    async (_name, long) => {
      const doc = buildDocumentModel(snapshot({}, { i1: long }), {
        ...template,
        paperSize,
      });
      for (const kind of ["paper", "solutions"] as const) {
        const pages = await readPages((await renderForTest(doc, kind)).bytes);
        const edge = PAGE_PT[paperSize][0] - MARGIN_PT.right + 0.5;
        for (const item of pages.flatMap((page) => page.items)) {
          expect(item.x + item.width, `${kind}: ${item.text}`).toBeLessThanOrEqual(edge);
        }
      }
    },
    90_000,
  );
});
