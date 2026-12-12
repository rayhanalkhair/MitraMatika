import { SaxesParser } from "saxes";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { snapshot, template, twoTierVersion, version } from "../test-support";
import { buildDocumentModel, keyRows } from "./document-model";
import { readPages } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument, type DocumentKind } from "./render-html";
import { renderPdf } from "./render-pdf";

const SLOW = 90_000;

const doc = buildDocumentModel(
  snapshot(
    {},
    {
      i1: version("Soal pilihan", "B"),
      i2: twoTierVersion("Berapa sisi miringnya?", "B", "C"),
    },
  ),
  template,
);

async function docxText(kind: DocumentKind): Promise<string> {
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
  return [...xml.matchAll(/<(?:w|m):t(?: [^>]*)?>([^<]*)<\/(?:w|m):t>/g)]
    .map((match) => match[1])
    .join(" ");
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

describe("pilihan ganda beralasan in the documents", () => {
  it("keys both letters and says what each tier is worth", () => {
    const row = keyRows(doc)[1];
    expect(row.answer).toBe("B, alasan C");
    const share = String(Math.round((row.points / 2) * 100) / 100).replace(".", ",");
    expect(row.note).toBe(`${share} poin per tingkat`);
  });

  it("prints the options, then the reasons, in the preview", () => {
    const paper = htmlOf("paper");
    expect(paper).toContain("Alasan:");
    expect(paper.indexOf("Jawab 1")).toBeLessThan(paper.indexOf("Alasan:"));
    expect(paper.indexOf("Alasan:")).toBeLessThan(paper.indexOf("Sebab 1"));
    expect(htmlOf("key")).toContain("B, alasan C");
    const solutions = htmlOf("solutions");
    expect(solutions).toContain("Jawab 2");
    expect(solutions).toContain("Alasan: C. Sebab 3");
  });

  it(
    "prints the same in the PDF",
    async () => {
      const paper = await pdfText("paper");
      expect(paper).toContain("Alasan:");
      expect(paper).toContain("Sebab 4");
      expect(await pdfText("key")).toContain("B, alasan C");
      expect(await pdfText("solutions")).toContain("Sebab 3");
    },
    SLOW,
  );

  it("prints the same in the Word file", async () => {
    const paper = await docxText("paper");
    expect(paper).toContain("Alasan:");
    expect(paper).toContain("Sebab 4");
    expect(await docxText("key")).toContain("B, alasan C");
    expect(await docxText("solutions")).toContain("Sebab 3");
  });
});
