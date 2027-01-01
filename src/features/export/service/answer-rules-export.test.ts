import { describe, expect, it } from "vitest";
import { parseFigure } from "@/features/figures/spec";
import type { AnswerRules, Exactness } from "@/lib/answer-rules";
import {
  essayVersion,
  ruledSnapshot,
  shortVersion,
  snapshot,
  template,
} from "../test-support";
import {
  buildDocumentModel,
  essayKeys,
  keyRows,
  type ExportDocument,
  type ExportVersion,
} from "./document-model";
import { renderDocument, type DocumentKind } from "./render-html";
import { documentSize } from "./render-pdf";

const rules = (
  exactness: Exactness,
  unit: AnswerRules["unit"] = "required",
): AnswerRules => ({ exactness, unit });

const EXACT: Exactness = { kind: "exact" };
const ROUND_2: Exactness = { kind: "round", places: 2 };
const HALF: Exactness = { kind: "tolerance", amount: "0.5" };

const itemsOf = (doc: ExportDocument) => doc.sections.flatMap((s) => s.items);
const only = (version: ExportVersion) =>
  buildDocumentModel(snapshot({}, { i1: version }), template);
const htmlOf = (doc: ExportDocument, kind: DocumentKind) =>
  renderDocument(doc, kind, { paper: "A4", font: "times" }).html.replace(
    /<style>[\s\S]*?<\/style>/g,
    "",
  );
/** The HTML of question 1 on the paper. */
const question = (doc: ExportDocument) =>
  /<div class="item" id="q-1">.*?(?=<div class="item" id="q-2">)/.exec(
    htmlOf(doc, "paper"),
  )![0];

const DOTS = ".".repeat(48);

describe("the rule of an isian singkat", () => {
  it.each([
    ["no rule", undefined, "cm", "cm", undefined, undefined],
    [
      "exact, unit required",
      rules(EXACT),
      "cm",
      "(tulis satuannya)",
      undefined,
      "Jawaban harus tepat. Satuan wajib ditulis: cm.",
    ],
    [
      "exact, unit optional",
      rules(EXACT, "optional"),
      "cm",
      "cm",
      undefined,
      "Jawaban harus tepat. Satuan tidak wajib ditulis.",
    ],
    ["exact, no unit", rules(EXACT), null, "", undefined, "Jawaban harus tepat."],
    [
      "rounded to a whole number, unit required",
      rules({ kind: "round", places: 0 }),
      "cm",
      "(tulis satuannya)",
      "Bulatkan ke satuan terdekat.",
      "Dibulatkan ke satuan terdekat. Satuan wajib ditulis: cm.",
    ],
    [
      "rounded, unit optional",
      rules(ROUND_2, "optional"),
      "cm",
      "cm",
      "Bulatkan sampai 2 desimal.",
      "Dibulatkan sampai 2 desimal. Satuan tidak wajib ditulis.",
    ],
    [
      "rounded, no unit",
      rules(ROUND_2),
      null,
      "",
      "Bulatkan sampai 2 desimal.",
      "Dibulatkan sampai 2 desimal.",
    ],
    [
      "a tolerance, unit required",
      rules(HALF),
      "cm",
      "(tulis satuannya)",
      undefined,
      "Boleh selisih sampai 0,5. Satuan wajib ditulis: cm.",
    ],
    [
      "a tolerance, no unit",
      rules(HALF, "optional"),
      null,
      "",
      undefined,
      "Boleh selisih sampai 0,5.",
    ],
  ] as const)("%s", (_, answerRules, unit, onLine, roundingLine, rule) => {
    const doc = only(
      shortVersion("Berapa panjangnya?", {
        unit,
        ...(answerRules ? { answerRules } : {}),
      }),
    );
    const [item] = itemsOf(doc);
    expect(item).toMatchObject({
      answerLineMd: `Jawaban: ${DOTS}${onLine ? ` ${onLine}` : ""}`,
    });
    expect("roundingLine" in item ? item.roundingLine : undefined).toBe(roundingLine);
    expect(keyRows(doc)[0].rule).toBe(rule);
  });

  it.each([
    ["the stem", "Bulatkan sampai satu desimal. Berapa hasilnya?", undefined],
    ["the stimulus", "Berapa hasilnya?", "Gunakan pembulatan dua desimal."],
  ])("asks for no rounding when %s already does", (_, stemMd, bodyMd) => {
    const doc = only({
      ...shortVersion(stemMd, { answerRules: rules(ROUND_2) }),
      ...(bodyMd ? { stimulus: { id: "s", bodyMd } } : {}),
    });
    expect(itemsOf(doc)[0]).not.toHaveProperty("roundingLine");
    expect(htmlOf(doc, "paper")).not.toContain("Bulatkan sampai 2 desimal.");
    expect(keyRows(doc)[0].rule).toBe("Dibulatkan sampai 2 desimal.");
  });
});

describe("rules in the HTML", () => {
  const doc = buildDocumentModel(ruledSnapshot(), template);

  it("asks for rounding after the stem and its figure, before the working", () => {
    const figure = parseFigure({
      kind: "table",
      headers: ["Hari"],
      rows: [["Senin"]],
    });
    if (!figure.ok) throw new Error(figure.error);
    const html = question(
      only({
        ...shortVersion("Hitung rata-ratanya.", {
          hitungan: true,
          answerRules: rules(ROUND_2),
        }),
        figure: figure.spec,
      }),
    );
    expect(html).toMatch(
      /<\/table><p class="extra">Bulatkan sampai 2 desimal\.<\/p><div class="short-answer"><p class="working">Cara:<\/p>/,
    );
  });

  it("asks for rounding before the ruled lines of an uraian, and says nothing of units", () => {
    const html = question(
      only(
        essayVersion("Hitung luasnya.", {
          unit: "cm",
          answerRules: rules({ kind: "round", places: 1 }),
        }),
      ),
    );
    expect(html).toMatch(
      /<\/div><p class="extra">Bulatkan sampai 1 desimal\.<\/p><div class="answer-lines">/,
    );
    expect(html).not.toContain("satuan");
    expect(html).not.toContain("Satuan");
  });

  it("states each rule once in the key, under its answer", () => {
    const key = htmlOf(doc, "key");
    const rows = [...key.matchAll(/<tr class="key-row">(.*?)<\/tr>/g)].map((m) => m[1]);
    expect(rows).toHaveLength(5);
    expect(rows[0]).not.toContain("<small>");
    expect(rows[1]).toContain(
      "7,07<br><small>Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm.</small></td>",
    );
    expect(rows[2]).toContain(
      "31,4<br><small>Boleh selisih sampai 0,5. Satuan tidak wajib ditulis.</small></td>",
    );
    expect(rows[3]).toContain("<br><small>Jawaban harus tepat.</small></td>");
    // The uraian: under its model answer below the table, not in the table.
    expect(rows[4]).not.toContain("<small>");
    expect(key).toContain(
      '<p class="extra">Jawaban model.</p><p class="extra">Dibulatkan ke satuan terdekat. Satuan wajib ditulis: cm².</p><p class="extra">Poin penilaian:</p>',
    );
    expect(key.match(/Dibulatkan ke satuan terdekat\./g)).toHaveLength(1);
    expect(essayKeys(doc)[0].keyPoints).toEqual(["Poin satu.", "Poin dua."]);
  });

  it("leaves the pembahasan as it is without rules", () => {
    const plain = ruledSnapshot();
    const versions = new Map(
      [...plain.versions].map(([id, version]) => {
        const copy = { ...version };
        if ("answerRules" in copy) delete copy.answerRules;
        return [id, copy];
      }),
    );
    expect(htmlOf(doc, "solutions")).toBe(
      htmlOf(buildDocumentModel({ ...plain, versions }, template), "solutions"),
    );
  });

  it("counts the added lines against the input cap", () => {
    const bare = only(essayVersion("Soal"));
    const ruled = only(essayVersion("Soal", { answerRules: rules(ROUND_2) }));
    const added = (kind: DocumentKind) =>
      documentSize(ruled, kind).chars - documentSize(bare, kind).chars;
    expect(added("paper")).toBe("Bulatkan sampai 2 desimal.".length);
    expect(added("key")).toBe("Dibulatkan sampai 2 desimal.".length);
    expect(added("solutions")).toBe(0);
  });
});
