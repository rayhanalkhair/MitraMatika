import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { pngFixture } from "@/lib/ai/picture-fixtures";
import type { StoredPicture } from "@/lib/illustration";
import { createMemoryStore } from "@/lib/storage/memory";
import { snapshot, template, version } from "../test-support";
import { buildDocumentModel, type ExportSnapshot } from "./document-model";
import { loadPictures } from "./load-pictures";
import { renderPdf } from "./render-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderDocument } from "./render-html";

const OWNER = "11111111-1111-4111-8111-111111111111";
const QUESTION = "22222222-2222-4222-8222-222222222222";
const KEY = `illustrations/${OWNER}/${QUESTION}/aa.png`;
const bytes = pngFixture(480, 320);
const stored: StoredPicture = {
  key: KEY,
  contentType: "image/png",
  width: 480,
  height: 320,
  bytes: bytes.byteLength,
  alt: 'Sebuah "kebun" <bunga>',
  promptHash: "x",
};
const A4 = { paper: "A4", font: "times" } as const;

function withPicture(overrides: Partial<StoredPicture> = {}): ExportSnapshot {
  const base = snapshot(
    {},
    { i1: { ...version("Soal kebun", "A"), picture: { ...stored, ...overrides } } },
  );
  // Item i1 is a question of this id, so that its key is its own.
  base.sections[0].items[0].questionId = QUESTION;
  return base;
}

const build = (pictures?: Map<string, Uint8Array>) =>
  buildDocumentModel(withPicture(), template, { pictures });
const first = (doc: ReturnType<typeof build>) => doc.sections[0].items[0];
const given = () => build(new Map([["v-i1", bytes]]));

describe("buildDocumentModel with pictures", () => {
  it("carries the picture whose bytes it was given, and marks one it was not", () => {
    expect(first(given()).picture).toMatchObject({
      contentType: "image/png",
      width: 480,
      height: 320,
      alt: stored.alt,
    });
    expect(first(given()).picture?.dataUri.startsWith("data:image/png;base64,")).toBe(
      true,
    );
    expect(first(given()).pictureMissing).toBeUndefined();
    expect(first(build(new Map()))).toMatchObject({ pictureMissing: true });
    expect(first(build(new Map())).picture).toBeUndefined();
  });
});

describe("the documents", () => {
  it.each(["paper", "solutions"] as const)(
    "print the picture at reduced width in the HTML %s, its words escaped",
    (kind) => {
      const { html } = renderDocument(given(), kind, A4);
      expect(html).toContain('<div class="picture"><img src="data:image/png;base64,');
      expect(html).toContain('alt="Sebuah &quot;kebun&quot; &lt;bunga&gt;"');
      expect(html).toContain(".picture img {");
    },
  );

  it("leaves the key without pictures", () => {
    expect(renderDocument(given(), "key", A4).html).not.toContain("data:image/png");
  });

  it.each(["paper", "solutions"] as const)(
    "embed the picture once in the Word %s",
    async (kind) => {
      const { bytes: file, warnings } = await renderDocxDocument(given(), kind, A4);
      const zip = await JSZip.loadAsync(file);
      const media = Object.keys(zip.files).filter(
        (name) => name.startsWith("word/media/") && !zip.files[name].dir,
      );
      expect(media).toHaveLength(1);
      const xml = await zip.file("word/document.xml")!.async("string");
      expect(xml).toContain("Sebuah &quot;kebun&quot; &lt;bunga&gt;");
      // 200 px wide: 1,905,000 EMU, and 2/3 of that high.
      expect(xml).toContain('cx="1905000" cy="1266825"');
      expect(warnings).toEqual([]);
    },
  );

  it("draws the picture into the PDF", async () => {
    const without = await renderPdf(build(), "paper");
    const with_ = await renderPdf(given(), "paper");
    expect(with_.bytes.byteLength).toBeGreaterThan(without.bytes.byteLength);
    expect(Buffer.from(with_.bytes).toString("latin1")).toContain("/Subtype /Image");
    expect(Buffer.from(without.bytes).toString("latin1")).not.toContain(
      "/Subtype /Image",
    );
  }, 60_000);
});

describe("loadPictures", () => {
  const load = async (value: ExportSnapshot, objects: [string, Uint8Array][]) => {
    const store = createMemoryStore();
    for (const [key, body] of objects) await store.put(key, body, "image/png");
    return loadPictures(store, OWNER, value);
  };

  it("reads each version's picture from the owner's own folder", async () => {
    const pictures = await load(withPicture(), [[KEY, bytes]]);
    expect([...pictures.keys()]).toEqual(["v-i1"]);
  });

  it.each([
    ["missing", withPicture(), []],
    ["not a picture", withPicture(), [[KEY, Buffer.from("<svg/>")]]],
    [
      "another owner's",
      withPicture({ key: `illustrations/${QUESTION}/${QUESTION}/aa.png` }),
      [[`illustrations/${QUESTION}/${QUESTION}/aa.png`, bytes]],
    ],
  ] as [string, ExportSnapshot, [string, Uint8Array][]][])(
    "leaves out a picture that is %s",
    async (_name, value, objects) => {
      expect((await load(value, objects)).size).toBe(0);
    },
  );

  it("leaves a picture out when the store fails", async () => {
    const pictures = await loadPictures(
      { get: () => Promise.reject(new Error("down")) },
      OWNER,
      withPicture(),
    );
    expect(pictures.size).toBe(0);
  });
});
