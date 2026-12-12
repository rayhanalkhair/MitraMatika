import { SaxesParser } from "saxes";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { matchingVersion, snapshot, template, version } from "../test-support";
import { buildDocumentModel, keyRows } from "./document-model";
import { readPages } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument, type DocumentKind } from "./render-html";
import { renderPdf } from "./render-pdf";

const SLOW = 90_000;
const PAPERS = ["A4", "F4"] as const;
type Paper = (typeof PAPERS)[number];

// Six premises and eight responses, each long enough to wrap: the widest this type gets.
const LONG = "dengan keterangan tambahan yang cukup panjang sehingga baris membungkus";
const premises = ["B", "C", "D", "E", "F", "G"].map((response, i): [string, string] => [
  `Pernyataan${String(i + 1)} ${LONG}`,
  response,
]);
const responses = Array.from(
  { length: 8 },
  (_, i) => `Pilihan${String.fromCharCode(65 + i)} ${LONG}`,
);

const docFor = (paper: Paper) =>
  buildDocumentModel(
    snapshot(
      {},
      {
        i1: version("Soal pilihan", "B"),
        i2: matchingVersion("Jodohkan setiap bangun.", premises, responses),
      },
    ),
    { ...template, paperSize: paper },
  );
const doc = docFor("A4");

async function docxText(kind: DocumentKind, paper: Paper = "A4"): Promise<string> {
  const { bytes, warnings } = await renderDocxDocument(docFor(paper), kind, {
    paper,
    font: "times",
  });
  expect(warnings).toEqual([]);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")!.async("string");
  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", (error) => {
    throw error;
  });
  parser.write(xml).close();
  return [...xml.matchAll(/<(?:w|m):t(?: [^>]*)?>([^<]*)<\/(?:w|m):t>/g)]
    .map((match) => match[1])
    .join(" ");
}

async function pdfPages(kind: DocumentKind, paper: Paper = "A4") {
  const { bytes, warnings } = await renderPdf(docFor(paper), kind);
  expect(warnings).toEqual([]);
  return readPages(bytes);
}
const pdfText = async (kind: DocumentKind) =>
  (await pdfPages(kind)).map((page) => page.text).join(" ");

const htmlOf = (kind: DocumentKind) => {
  const { html, warnings } = renderDocument(doc, kind, { paper: "A4", font: "times" });
  expect(warnings).toEqual([]);
  return html.replace(/<style>[\s\S]*?<\/style>/g, "");
};

const KEY = "(1) B, (2) C, (3) D, (4) E, (5) F, (6) G";

describe("menjodohkan in the documents", () => {
  it("keys every pair and says what each is worth", () => {
    const row = keyRows(doc)[1];
    expect(row.answer).toBe(KEY);
    const share = String(Math.round((row.points / 6) * 100) / 100).replace(".", ",");
    expect(row.note).toBe(`${share} poin per pasangan`);
  });

  it("prints the instruction and a three-column table in the preview", () => {
    const paper = htmlOf("paper");
    expect(paper).toContain("Jodohkan setiap pernyataan di kolom kiri");
    expect(paper).toContain('<table class="matching">');
    expect(paper).toContain("<th>Pernyataan</th><th>Jawab</th><th>Pilihan</th>");
    const table = /<table class="matching">[\s\S]*?<\/table>/.exec(paper)?.[0] ?? "";
    expect(table.match(/<tr>/g)).toHaveLength(1 + responses.length);
    expect(paper).not.toContain(KEY);
    expect(htmlOf("key")).toContain(KEY);
    const solutions = htmlOf("solutions");
    expect(solutions).toContain("(1) Pernyataan1");
    expect(solutions).toContain(": B. PilihanB");
  });

  it.each(PAPERS)(
    "fits six premises on %s in the PDF, inside the page",
    async (paper) => {
      const pages = await pdfPages("paper", paper);
      const text = pages.map((page) => page.text).join(" ");
      for (let i = 1; i <= 6; i += 1) expect(text).toContain(`Pernyataan${String(i)}`);
      for (const letter of "ABCDEFGH") expect(text).toContain(`Pilihan${letter}`);
      for (const page of pages) {
        for (const item of page.items) {
          expect(item.x).toBeGreaterThanOrEqual(0);
          expect(item.x + item.width).toBeLessThanOrEqual(page.width + 0.5);
          expect(item.y).toBeGreaterThan(0);
          expect(item.y).toBeLessThan(page.height);
        }
      }
      // The two columns stay apart: a premise never runs into the responses.
      const all = pages.flatMap((page) => page.items);
      const responseX = Math.min(
        ...all.filter((item) => /^[A-H]\. Pilihan/.test(item.text)).map((item) => item.x),
      );
      for (const item of all.filter((item) => item.text.includes("Pernyataan"))) {
        if (item.x < responseX) {
          expect(item.x + item.width).toBeLessThanOrEqual(responseX);
        }
      }
    },
    SLOW,
  );

  it(
    "keeps the answer column's heading whole in the PDF",
    async () => {
      const items = (await pdfPages("paper")).flatMap((page) => page.items);
      expect(items.map((item) => item.text)).toContain("Jawab");
    },
    SLOW,
  );

  it(
    "prints the key and the solutions in the PDF",
    async () => {
      expect(await pdfText("key")).toContain("per pasangan");
      expect(await pdfText("solutions")).toContain("PilihanG");
    },
    SLOW,
  );

  it.each(PAPERS)("prints the same in the Word file on %s", async (paper) => {
    const text = await docxText("paper", paper);
    expect(text).toContain("Jodohkan setiap pernyataan di kolom kiri");
    expect(text).toContain("Pernyataan6");
    expect(text).toContain("PilihanH");
    expect(await docxText("key", paper)).toContain(KEY);
    expect(await docxText("solutions", paper)).toContain("PilihanG");
  });
});
