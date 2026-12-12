import { SaxesParser } from "saxes";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { essayVersion, snapshot, template, version } from "../test-support";
import { buildDocumentModel, essayKeys, keyRows } from "./document-model";
import { readPages } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument, type DocumentKind } from "./render-html";
import { documentSize, renderPdf } from "./render-pdf";

const SLOW = 90_000;

const snap = snapshot(
  {},
  {
    i1: version("Soal pilihan", "B"),
    i2: essayVersion("Hitung diagonalnya.", {
      answerDisplayMd: "Diagonalnya $\\sqrt{100} = 10$ cm.",
      keyPoints: ["Menulis rumus Pythagoras.", "Menghitung akarnya."],
    }),
  },
);
const doc = buildDocumentModel(snap, { ...template, answerLines: 9 });

async function docx(kind: DocumentKind): Promise<{ text: string; xml: string }> {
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

describe("uraian in the documents", () => {
  it("takes the answer lines from the template, 6 without one", () => {
    const lines = (model: ReturnType<typeof buildDocumentModel>) =>
      model.sections
        .flatMap((section) => section.items)
        .flatMap((item) => (item.type === "essay" ? [item.lines] : []));
    expect(lines(doc)).toEqual([9]);
    expect(lines(buildDocumentModel(snap, null))).toEqual([6]);
  });

  it("points the key row to the model answer printed below the table", () => {
    const row = keyRows(doc)[1];
    expect(row).toMatchObject({ answer: "Lihat jawaban uraian di bawah", rich: false });
    expect(essayKeys(doc)).toMatchObject([
      {
        number: row.number,
        keyPoints: ["Menulis rumus Pythagoras.", "Menghitung akarnya."],
      },
    ]);
  });

  it("prints ruled lines on the paper and nothing of the key", () => {
    const paper = htmlOf("paper");
    expect(count(paper, /<div class="rule"><\/div>/g)).toBe(9);
    expect(paper).not.toContain("Menulis rumus Pythagoras.");
    expect(paper).not.toContain("Diagonalnya");
    const key = htmlOf("key");
    expect(key).toContain("Jawaban uraian");
    expect(key).toContain("Poin penilaian:");
    expect(key).toContain("Menulis rumus Pythagoras.");
    const solutions = htmlOf("solutions");
    expect(solutions).toContain("Menghitung akarnya.");
    expect(solutions).toContain("Langkah satu.");
  });

  it(
    "prints the same in the PDF",
    async () => {
      const paper = await pdfText("paper");
      expect(paper).toContain("Hitung diagonalnya.");
      expect(paper).not.toContain("Menulis rumus Pythagoras.");
      expect(await pdfText("key")).toContain("Menulis rumus Pythagoras.");
      expect(await pdfText("solutions")).toContain("Menghitung akarnya.");
    },
    SLOW,
  );

  it("prints the same in the Word file", async () => {
    const paper = await docx("paper");
    expect(paper.text).not.toContain("Menulis rumus");
    expect(count(paper.xml, /<w:bottom w:val="single"/g)).toBeGreaterThanOrEqual(9);
    expect((await docx("key")).text).toContain("Menulis rumus Pythagoras.");
    expect((await docx("solutions")).text).toContain("Menghitung akarnya.");
  });
});

describe("uraian and the input caps", () => {
  it("counts the model answer and the key points printed with the key", () => {
    const essay = buildDocumentModel(
      snapshot(
        {},
        {
          i1: essayVersion("Soal", {
            answerDisplayMd: "$1$",
            keyPoints: ["$2$ dan $3$", "$4$"],
          }),
        },
      ),
      template,
    );
    const plain = buildDocumentModel(snapshot(), template);
    expect(
      documentSize(essay, "key").formulas - documentSize(plain, "key").formulas,
    ).toBe(4);
  });
});
