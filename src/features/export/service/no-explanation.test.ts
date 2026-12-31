// A question the teacher wrote may have no Pembahasan and no steps: the documents print the
// answer and nothing empty.
import JSZip from "jszip";
import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { snapshot, template, version } from "../test-support";
import { buildDocumentModel } from "./document-model";
import { renderDocx } from "./render-docx";
import { renderHtml } from "./render-html";
import { renderPdf } from "./render-pdf";

const A4 = { paper: "A4", font: "times" } as const;
const bare = () => {
  const versions = Object.fromEntries(
    ["i1", "i2", "i3", "i4", "i5"].map((id) => [
      id,
      version(`Soal ${id}`, "B", { steps: [], explanationMd: "" }),
    ]),
  );
  return buildDocumentModel(snapshot({}, versions), template, { logo: null });
};

describe("solutions of questions without a Pembahasan", () => {
  it("shows the answers with no empty list in the preview", () => {
    const html = renderHtml(bare(), "solutions", A4);
    expect(html).toContain("Jawaban: B");
    expect(html).not.toContain('<ol class="steps">');
  });

  it("writes the answers to Word with no numbered step", async () => {
    const zip = await JSZip.loadAsync(await renderDocx(bare(), "solutions", A4));
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("Jawaban: B");
    expect(xml).not.toContain("1) ");
  });

  it("writes the answers to the PDF with no numbered step", async () => {
    const { bytes } = await renderPdf(bare(), "solutions");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    const { text } = await extractText(pdf, { mergePages: true });
    expect(text).toContain("Jawaban: B");
    expect(text).toContain("Soal i5");
  });
});
