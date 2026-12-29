import { SaxesParser } from "saxes";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { complexVersion, snapshot, template, version } from "../test-support";
import { buildDocumentModel, keyRows } from "./document-model";
import { readPages } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument, type DocumentKind } from "./render-html";
import { renderPdf } from "./render-pdf";

const SLOW = 90_000;

// A mixed paper with the three PG kompleks variants.
const doc = buildDocumentModel(
  snapshot(
    {},
    {
      i1: version("Soal pilihan", "B"),
      i2: complexVersion("Perhatikan bilangan enam.", "true_false", [
        ["Enam itu genap.", true],
        ["Enam itu prima.", false],
        ["Nilai $\\frac{6}{2}$ adalah tiga.", true],
      ]),
      i3: complexVersion("Sebuah toko memberi diskon.", "agree", [
        ["Harga turun.", true],
        ["Harga naik.", false],
        ["Pembeli membayar lebih murah.", true],
      ]),
      i4: complexVersion("Pilih bilangan genap.", "multi_select", [
        ["Dua", true],
        ["Tiga", false],
        ["Empat", true],
        ["Lima", false],
      ]),
    },
  ),
  template,
);

async function docxText(kind: DocumentKind): Promise<{ text: string; xml: string }> {
  const { bytes, warnings } = await renderDocxDocument(doc, kind, {
    paper: "A4",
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
  const text = [...xml.matchAll(/<(?:w|m):t(?: [^>]*)?>([^<]*)<\/(?:w|m):t>/g)]
    .map((match) => match[1])
    .join(" ");
  return { text, xml };
}

async function pdfText(kind: DocumentKind): Promise<string> {
  const { bytes, warnings } = await renderPdf(doc, kind);
  expect(warnings).toEqual([]);
  const pages = await readPages(bytes);
  return pages.map((page) => page.text).join(" ");
}

const htmlOf = (kind: DocumentKind) => {
  const { html, warnings } = renderDocument(doc, kind, { paper: "A4", font: "times" });
  expect(warnings).toEqual([]);
  return html.replace(/<style>[\s\S]*?<\/style>/g, "");
};

const count = (text: string, pattern: RegExp) => text.match(pattern)?.length ?? 0;
// The words a paper may not give away: the verdict beside a statement.
const VERDICT = /\)\s*(?:Benar|Salah|Sesuai|Tidak sesuai)\b|:\s*(?:Benar|Salah)\b/;

describe("PG kompleks in the documents", () => {
  it("keys the letters of a multi_select and the verdict of each statement", () => {
    expect(keyRows(doc).slice(1, 4)).toMatchObject([
      { answer: "(1) Benar, (2) Salah, (3) Benar", rich: false },
      { answer: "(1) Sesuai, (2) Tidak sesuai, (3) Sesuai", rich: false },
      { answer: "A dan C", rich: false },
    ]);
  });

  it("prints tick tables and the instruction in the preview", () => {
    const paper = htmlOf("paper");
    expect(count(paper, /<table class="statements">/g)).toBe(2);
    expect(paper).toContain("<th>Pernyataan</th><th>Benar</th><th>Salah</th>");
    expect(paper).toContain("<th>Pernyataan</th><th>Sesuai</th><th>Tidak sesuai</th>");
    expect(paper).toContain("Pilih semua jawaban yang benar.");
    expect(paper).toContain("Enam itu prima.");
    expect(paper).toContain("Empat");
    expect(paper).not.toMatch(VERDICT);
    expect(htmlOf("key")).toContain("(1) Sesuai, (2) Tidak sesuai");
    const solutions = htmlOf("solutions");
    expect(solutions).toContain("Enam itu prima: Salah");
    expect(solutions).toContain("Harga naik: Tidak sesuai");
    // The letters, then each option on a line of its own, with no doubled punctuation.
    expect(solutions).toContain("Jawaban: A dan C<br>A. Dua: Benar<br>B. Tiga: Salah");
    expect(solutions).not.toContain(".:");
  });

  it(
    "prints the same in the PDF",
    async () => {
      const paper = await pdfText("paper");
      expect(count(paper, /Pernyataan/g)).toBe(2);
      expect(paper).toContain("Tidak sesuai");
      expect(paper).toContain("Pilih semua jawaban yang benar.");
      expect(paper).toContain("Enam itu prima.");
      expect(paper).not.toMatch(VERDICT);
      expect(await pdfText("key")).toContain("A dan C");
      expect(await pdfText("solutions")).toContain("Enam itu prima: Salah");
    },
    SLOW,
  );

  it("prints the same in the Word file", async () => {
    const paper = await docxText("paper");
    expect(count(paper.text, /Pernyataan/g)).toBe(2);
    // Two statement tables, each with a repeated header row.
    expect(count(paper.xml, /<w:tblHeader/g)).toBe(2);
    expect(paper.text).toContain("Pilih semua jawaban yang benar.");
    expect(paper.text).not.toMatch(VERDICT);
    expect((await docxText("key")).text).toContain("A dan C");
    expect((await docxText("solutions")).text).toContain("Enam itu prima: Salah");
  });
});

describe("partial credit on the key (D-053)", () => {
  it("says what each statement is worth", () => {
    const rows = keyRows(doc);
    for (const row of rows.slice(1, 4)) {
      const parts = row.number === rows[3].number ? 4 : 3;
      const unit = parts === 4 ? "pilihan" : "pernyataan";
      const share = String(Math.round((row.points / parts) * 100) / 100).replace(
        ".",
        ",",
      );
      expect(row.note).toBe(`${share} poin per ${unit}`);
    }
    expect(rows[0].note).toBeUndefined();
  });

  it(
    "shows the split in all three keys",
    async () => {
      const note = /poin per pernyataan/g;
      expect(count(htmlOf("key"), note)).toBe(2);
      expect(htmlOf("key")).toContain("poin per pilihan");
      expect(count((await docxText("key")).text, note)).toBe(2);
      expect(await pdfText("key")).toContain("poin per pilihan");
    },
    SLOW,
  );
});
