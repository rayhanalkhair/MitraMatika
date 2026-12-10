import { SaxesParser } from "saxes";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { shortVersion, snapshot, template, version } from "../test-support";
import { buildDocumentModel, keyRows } from "./document-model";
import { readPages } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument, type DocumentKind } from "./render-html";
import { renderPdf } from "./render-pdf";

const SLOW = 90_000;

// A mixed paper: multiple choice, an isian singkat with accepted forms and a unit, and a hitungan.
const doc = buildDocumentModel(
  snapshot(
    {},
    {
      i1: version("Soal pilihan", "B"),
      i2: shortVersion("Berapa panjang sisi itu?", {
        answerDisplayMd: "12,5",
        unit: "cm",
        accepted: ["25/2"],
      }),
      i3: shortVersion("Hitung luasnya.", { hitungan: true }),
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
    .join("");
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

const lines = (text: string) => text.match(/Jawaban: \.{10,}/g) ?? [];

describe("isian singkat in the documents", () => {
  it("keys the answer with its other forms, as math", () => {
    const rows = keyRows(doc);
    expect(rows[0]).toMatchObject({ answer: "B", rich: false });
    expect(rows[1]).toMatchObject({ answer: "12,5 atau 25/2", rich: true });
    expect(rows[2]).toMatchObject({ answer: "$\\frac{3}{4}$", rich: true });
  });

  it("puts an answer line, and space for the working, in the preview", () => {
    const paper = htmlOf("paper");
    expect(lines(paper)).toHaveLength(2);
    expect(paper).toContain(" cm");
    expect(paper.match(/class="working-space"/g)).toHaveLength(1);
    expect(paper).toContain("Cara:");
    expect(paper).not.toContain("12,5");
    expect(htmlOf("key")).toContain("12,5 atau 25/2");
    expect(htmlOf("key")).toContain('class="katex"');
    expect(htmlOf("solutions")).toContain("Jawaban: 12,5 atau 25/2");
  });

  it(
    "prints the same in the PDF",
    async () => {
      const paper = await pdfText("paper");
      expect(lines(paper)).toHaveLength(2);
      expect(paper.match(/Cara:/g)).toHaveLength(1);
      expect(paper).not.toContain("12,5");
      expect(await pdfText("key")).toContain("12,5 atau 25/2");
      expect(await pdfText("solutions")).toContain("12,5 atau 25/2");
    },
    SLOW,
  );

  it("prints the same in the Word file", async () => {
    const paper = await docxText("paper");
    expect(lines(paper.text)).toHaveLength(2);
    expect(paper.text.match(/Cara:/g)).toHaveLength(1);
    expect(paper.text).not.toContain("12,5");
    const key = await docxText("key");
    expect(key.text).toContain("12,5 atau 25/2");
    expect(key.xml).toContain("<m:oMath>");
    expect((await docxText("solutions")).text).toContain("Jawaban: 12,5 atau 25/2");
  });
});
