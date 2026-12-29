// A stimulus set on paper: the stimulus once, above the questions that share it.
import JSZip from "jszip";
import { isValidElement, type ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
import { snapshot, template, version } from "../test-support";
import { buildDocumentModel, type ExportDocument } from "./document-model";
import { ExportPdfDocument } from "./pdf/document";
import { loadPdfFonts } from "./pdf/fonts";
import { newContext, readPages, renderForTest } from "./pdf/test-pdf";
import { renderDocxDocument } from "./render-docx";
import { renderHtml } from "./render-html";
import { documentSize } from "./render-pdf";

const table: FigureSpec = (() => {
  const parsed = parseFigure({
    kind: "table",
    headers: ["Jam", "Tarif"],
    rows: [["1", "Rp2.000"]],
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed.spec;
})();

/** The standard five items, the second to the fourth sharing one stimulus across one section. */
const withSet = (figure: FigureSpec | null = null): ExportDocument => {
  const base = snapshot();
  const stimulus = { id: "s", bodyMd: "Tarif parkir di pasar.", figure };
  const versions = new Map(base.versions);
  for (const n of [2, 3]) {
    versions.set(`v-i${String(n)}`, version(`Soal i${String(n)}`, "B", { stimulus }));
  }
  return buildDocumentModel(snapshot({ versions }), template);
};

const HEADING = "Bacalah teks berikut untuk menjawab soal nomor 2–3.";
const count = (text: string, part: string) => text.split(part).length - 1;

describe("a stimulus set in the document model", () => {
  it("hangs the stimulus on the first question, naming the numbers of the set", () => {
    const items = withSet().sections.flatMap((section) => section.items);
    expect(items.map((item) => item.stimulus?.heading)).toEqual([
      undefined,
      HEADING,
      undefined,
      undefined,
      undefined,
    ]);
    expect(items[1].stimulus?.bodyMd).toBe("Tarif parkir di pasar.");
  });

  it("names a table as one, and counts its text into the size caps", () => {
    const doc = withSet(table);
    expect(doc.sections[0].items[1].stimulus?.heading).toContain(
      "Perhatikan tabel berikut",
    );
    const plain = buildDocumentModel(snapshot(), template);
    expect(documentSize(withSet(), "paper").chars).toBeGreaterThan(
      documentSize(plain, "paper").chars,
    );
  });
});

// The React-PDF elements under `node`, depth first.
function* elements(node: unknown): Generator<ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node) yield* elements(child);
    return;
  }
  if (!isValidElement<Record<string, unknown>>(node)) return;
  yield node;
  yield* elements(node.props.children);
}

describe("a stimulus saved with a Markdown table in its text", () => {
  // As sets were saved before tables were converted.
  const OLD_BODY = [
    "Data yang tercatat untuk 3 siswa adalah:",
    "| Siswa | Jumlah buah |",
    "|-------|-------------|",
    "| 1 | 2 |",
    "| 2 | 3 |",
    "| 3 | 2 |",
    "Selain itu, ada 2 siswa laki-laki.",
  ].join("\n");
  const oldSet = (): ExportDocument => {
    const base = snapshot();
    const stimulus = { id: "s", bodyMd: OLD_BODY, figure: null };
    const versions = new Map(base.versions);
    for (const n of [2, 3]) {
      versions.set(`v-i${String(n)}`, version(`Soal i${String(n)}`, "B", { stimulus }));
    }
    return buildDocumentModel(snapshot({ versions }), template);
  };

  it("prints the table as a table, not as rows of pipes", async () => {
    const shared = oldSet().sections[0].items[1].stimulus;
    expect(shared?.heading).toContain("Perhatikan tabel berikut");
    expect(shared?.bodyMd).not.toContain("|");
    expect(shared?.bodyMd).toContain("Selain itu");
    expect(shared?.figure).toBeDefined();
    const zip = await JSZip.loadAsync(
      (await renderDocxDocument(oldSet(), "paper", { paper: "A4", font: "times" })).bytes,
    );
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).not.toContain("|-------|");
    expect(xml).toContain("Jumlah buah");
  }, 60_000);
});

describe("a stimulus set on a PDF page", () => {
  it("is one unbreakable block with its first question", async () => {
    await loadPdfFonts();
    const tree = ExportPdfDocument({ doc: withSet(), kind: "paper", ctx: newContext() });
    const together = [...elements(tree)].some((element) => {
      if (element.props.wrap !== false) return false;
      const inside = [...elements(element.props.children)];
      return (
        inside.some((child) => String(child.key).includes("stimulus-i2")) &&
        inside.some((child) => child.props.id === "q-2")
      );
    });
    expect(together).toBe(true);
  });

  // A block holding the stimulus and these question ids, none of them split from the others.
  const blockWith = (tree: unknown, ids: string[]) =>
    [...elements(tree)].some((element) => {
      if (element.props.wrap !== false) return false;
      const inside = [...elements(element.props.children)];
      return (
        inside.some((child) => String(child.key).includes("stimulus-i2")) &&
        ids.every((id) => inside.some((child) => child.props.id === id))
      );
    });

  it("breaks before a set only where a measured layout asked for it", async () => {
    await loadPdfFonts();
    const tree = (alone: number[]) =>
      ExportPdfDocument({
        doc: withSet(),
        kind: "paper",
        ctx: newContext(),
        sets: {
          moves: new Map(alone.map((unit) => [unit, "alone" as const])),
          seen: new Map(),
        },
      });
    const breaksAtSet = (root: unknown) =>
      [...elements(root)].some(
        (element) =>
          String(element.key).startsWith("probe-start:") && element.props.break === true,
      );
    // The set is the second unit (index 1) of the paper.
    expect(breaksAtSet(tree([]))).toBe(false);
    expect(breaksAtSet(tree([1]))).toBe(true);
    // Questions are never pulled into one unbreakable block with the whole set.
    expect(blockWith(tree([]), ["q-2", "q-3"])).toBe(false);
  });

  it("lets a set taller than a page flow, keeping the stimulus with its first question", async () => {
    await loadPdfFonts();
    const doc = withSet();
    const long = "Tarif parkir di pasar berubah setiap jam. ".repeat(60);
    for (const item of doc.sections[0].items) {
      if (item.stimulus) item.stimulus = { ...item.stimulus, bodyMd: long };
    }
    const tree = ExportPdfDocument({ doc, kind: "paper", ctx: newContext() });
    expect(blockWith(tree, ["q-2", "q-3"])).toBe(false);
  });
});

describe("a stimulus set across PDF pages", () => {
  // The standard items with a set of two whose stimulus is `n` sentences long.
  const longSet = (n: number): ExportDocument => {
    const base = snapshot();
    const stimulus = {
      id: "s",
      bodyMd: "Tarif parkir di pasar berubah setiap jam menurut aturan. ".repeat(n),
      figure: null,
    };
    const versions = new Map(base.versions);
    for (const k of [2, 3]) {
      versions.set(`v-i${String(k)}`, version(`Soal i${String(k)}`, "B", { stimulus }));
    }
    return buildDocumentModel(snapshot({ versions }), template);
  };
  const pagesOf = async (doc: ExportDocument) => {
    const pages = await readPages((await renderForTest(doc, "paper")).bytes);
    const at = (text: string) => pages.findIndex((page) => page.text.includes(text)) + 1;
    return { stimulus: at("Tarif parkir"), first: at("Soal i2"), last: at("Soal i3") };
  };

  it("starts a set on a fresh page when it fits one but not the rest of the current page", async () => {
    // Estimated at about 1.1 pages (the estimate runs high), really shorter than a page.
    const where = await pagesOf(longSet(50));
    expect(where.stimulus).toBe(2);
    expect(where.first).toBe(2);
    expect(where.last).toBe(2);
  }, 60_000);

  it("takes the section heading along when the set opens the section", async () => {
    const base = snapshot();
    const stimulus = {
      id: "s",
      bodyMd: "Tarif parkir di pasar berubah setiap jam menurut aturan. ".repeat(50),
      figure: null,
    };
    const versions = new Map(base.versions);
    for (const k of [1, 2]) {
      versions.set(`v-i${String(k)}`, version(`Soal i${String(k)}`, "B", { stimulus }));
    }
    // A long title block leaves too little of page 1 for the set.
    const doc = buildDocumentModel(
      snapshot({ versions, instructionsMd: "Kerjakan dengan teliti. ".repeat(120) }),
      template,
    );
    const pages = await readPages((await renderForTest(doc, "paper")).bytes);
    const at = (text: string) => pages.findIndex((page) => page.text.includes(text)) + 1;
    expect(at("Tarif parkir")).toBeGreaterThan(1);
    expect(at("A. Pilihan ganda")).toBe(at("Tarif parkir"));
    expect(at("Soal i2")).toBe(at("Tarif parkir"));
  }, 60_000);

  it("starts a set under the title block where it falls, not on a fresh page", async () => {
    const base = snapshot();
    const stimulus = {
      id: "s",
      bodyMd: "Tarif parkir di pasar berubah setiap jam menurut aturan. ".repeat(56),
      figure: null,
    };
    const versions = new Map(base.versions);
    for (const k of [1, 2, 3]) {
      versions.set(`v-i${String(k)}`, version(`Soal i${String(k)}`, "B", { stimulus }));
    }
    const doc = buildDocumentModel(
      snapshot({ versions, instructionsMd: "Kerjakan dengan teliti. ".repeat(60) }),
      template,
    );
    const pages = await readPages((await renderForTest(doc, "paper")).bytes);
    const at = (text: string) => pages.findIndex((page) => page.text.includes(text)) + 1;
    // Moving the set would leave page 1 with only the title block and the heading.
    expect(at("A. Pilihan ganda")).toBe(1);
    expect(at("Tarif parkir")).toBe(1);
    expect(at("Soal i3")).toBe(2);
  }, 60_000);

  it("lets a set longer than a page flow from where it starts", async () => {
    const where = await pagesOf(longSet(70));
    expect(where.stimulus).toBe(1);
    expect(where.last).toBeGreaterThan(1);
  }, 60_000);
});

describe("a stimulus set in the three renderers", () => {
  it.each(["paper", "solutions"] as const)(
    "prints it once in the %s, before its first question, with its table",
    async (kind) => {
      const doc = withSet(table);
      const html = renderHtml(doc, kind, { paper: "A4", font: "times" });
      const pdf = (await readPages((await renderForTest(doc, kind)).bytes))
        .map((page) => page.text)
        .join(" ");
      const zip = await JSZip.loadAsync(
        (await renderDocxDocument(doc, kind, { paper: "A4", font: "times" })).bytes,
      );
      const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
      for (const text of [html.slice(html.indexOf("<body")), pdf, xml]) {
        expect(count(text, "Tarif parkir di pasar.")).toBe(1);
        // The table's description repeats its cells in the preview, so only presence is checked.
        expect(text).toContain("Rp2.000");
        expect(text.indexOf("Tarif parkir")).toBeLessThan(text.indexOf("Soal i2"));
        expect(text.indexOf("Soal i1")).toBeLessThan(text.indexOf("Tarif parkir"));
      }
    },
    60_000,
  );

  it("chains the questions of a set in Word, so the set moves to a new page as one", async () => {
    const keeps = async (doc: ExportDocument) => {
      const zip = await JSZip.loadAsync(
        (await renderDocxDocument(doc, "paper", { paper: "A4", font: "times" })).bytes,
      );
      const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
      return count(xml, "<w:keepNext/>");
    };
    const set = withSet();
    const loose = structuredClone(set);
    for (const item of loose.sections[0].items) {
      if (item.stimulus) item.stimulus = { ...item.stimulus, questions: 1 };
    }
    // Two questions in the set: one link between them, none after the last.
    expect((await keeps(set)) - (await keeps(loose))).toBe(1);
  }, 60_000);

  it("leaves the key without the stimulus", () => {
    const html = renderHtml(withSet(), "key", { paper: "A4", font: "times" });
    expect(html).not.toContain("Tarif parkir");
  });
});
