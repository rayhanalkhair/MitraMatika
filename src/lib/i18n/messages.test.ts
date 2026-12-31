import { describe, expect, it } from "vitest";
import enMessages from "../../../messages/en.json";
import idMessages from "../../../messages/id.json";

function flatten(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") return { [prefix]: value };
  const out: Record<string, string> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    Object.assign(out, flatten(child, prefix ? `${prefix}.${key}` : key));
  }
  return out;
}

// The names of the ICU arguments of a message: `{name}`, `{name, number}`, `{name, plural, ...}`,
// `{name, select, ...}` and the arguments nested in plural/select branches. Text between
// apostrophes is an ICU literal and is skipped.
export function icuArguments(message: string): string[] {
  const names = new Set<string>();
  const scan = (text: string): void => {
    let i = 0;
    while (i < text.length) {
      const ch = text[i];
      if (ch === "'") {
        const close = text.indexOf("'", i + 1);
        i = close === -1 ? text.length : close + 1;
      } else if (ch === "{") {
        let depth = 1;
        let j = i + 1;
        while (j < text.length && depth > 0) {
          if (text[j] === "{") depth += 1;
          else if (text[j] === "}") depth -= 1;
          j += 1;
        }
        const body = text.slice(i + 1, j - 1);
        const name = /^\s*([^\s,}]+)/.exec(body)?.[1];
        if (name) names.add(name);
        const comma = body.indexOf(",");
        if (comma !== -1) {
          const rest = body.slice(comma + 1);
          if (/^\s*(plural|select|selectordinal)\s*,/.test(rest)) {
            // Each `selector {branch}` pair: the branch text is a message of its own.
            let k = rest.indexOf("{");
            while (k !== -1) {
              let branchDepth = 1;
              let m = k + 1;
              while (m < rest.length && branchDepth > 0) {
                if (rest[m] === "{") branchDepth += 1;
                else if (rest[m] === "}") branchDepth -= 1;
                m += 1;
              }
              scan(rest.slice(k + 1, m - 1));
              k = rest.indexOf("{", m);
            }
          }
        }
        i = j;
      } else {
        i += 1;
      }
    }
  };
  scan(message);
  return [...names].sort();
}

const id = flatten(idMessages);
const en = flatten(enMessages);

describe("icuArguments", () => {
  it("extracts plain, formatted and nested arguments", () => {
    expect(icuArguments("Halo")).toEqual([]);
    expect(icuArguments("{a} dan {b}")).toEqual(["a", "b"]);
    expect(icuArguments("{n, number} item")).toEqual(["n"]);
    expect(icuArguments("{n, plural, one {# {thing}} other {# things}}")).toEqual([
      "n",
      "thing",
    ]);
    expect(icuArguments("'{literal}' {x}")).toEqual(["x"]);
  });
});

describe("message catalogs", () => {
  it("has exactly the same keys in id.json and en.json", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(id).sort());
  });

  it("has no empty message", () => {
    for (const [key, value] of [...Object.entries(id), ...Object.entries(en)]) {
      expect(value.trim().length, key).toBeGreaterThan(0);
    }
  });

  it("uses the same ICU argument names in every id/en pair", () => {
    for (const key of Object.keys(id)) {
      expect(icuArguments(en[key]), key).toEqual(icuArguments(id[key]));
    }
  });

  it("has the 22 argument-taking messages the old copy functions became, plus 3 account emails, the resend countdown and the account-deletion prompt and the daily limit, and 7 for the bank filters (page range, page label, grade, remove, three pills), and 10 for the question editor (choice text, key choice, the step limit hint, step label, the remove, up and down labels of a step, the choice-required sentence, the too-long sentence and the too-many-steps sentence), and 4 for regeneration (hint length, daily limit, two version labels), and 1 for the history version label, and 6 for the trash (deleted date, days left, two button labels, version count, move label), and 4 for the document templates (make default, edit, header line number, preview subject), and 24 for the assessment builder (counts, dates, grade, template name, item numbers and versions, picker heading, result and paging, the new-questions offer), and 10 for scoring and approval (point label, scaled share, total, problem count, approval date, four item problems, the total problem), and 4 for the document preview (where a formula failed: question text, option, step, section), and 4 for the export panel (expiry date, download label, warning item, hourly limit), and 13 for the assessment and template trash (summary, two button labels each, three confirmation counts, in use by, two move labels, two in-use refusals, the pinned-question note), and 7 for the material upload (storage meter, uploading, checking, done, failed, cancelled, progress label), and 24 for the materials library (page count, grade, match page, folder, paging summary, page label, folder count, folder place, text-quality summary, pages to check, reasons, confirmation date, five chapter field labels, two material and two folder trash labels, chapter count, two move labels), and 1 for the structure proposal limit, and 3 for the structure editor (a chapter with a bad value, a chapter past the last page, the chapter limit), and 10 for OCR and page review (page of total, page image label, page text label, marked parts, text too long, pages left today, page checkbox, preparing progress, pages queued, too many pages), and 2 for OCR refusals (blank pages, overwriting a correction), and 4 for material sources (chapter page range, page list hint, source label, source without a page), and 13 for the solver (solves left, character count, chosen photo, upload progress, three refusals with limits, two uncertain-reading items, method, rounding, step count, step label, the disagreeing cross-check), and 3 for the solver trash (two button labels, solution count), and 3 for the shared vision cap (two counters left, the refusal), and 2 for the waiting page (the account line, the time of a check), and 3 for the admin notice, digest and storage alert emails, and 1 for the level split of a request, and 2 for the range of questions being written, and 5 for the composition of a request (two stepper labels, the total, the remainder of the day and the over-remainder sentence), and 3 for approving all that passed (the button count, the done count, the partial line), and 3 for the review page (the header line, the written count, the more-questions link), and 1 for the low daily remainder on Beranda, and 1 for the accepted forms hint of an isian singkat, and 1 for a failed formula in an answer, and 5 for editing a PG kompleks (statement label, too few keys, three key labels), and 2 for editing an uraian (the key points hint and refusal), and 3 for editing a two-tier question (reason label, reason key, empty reason), and 1 for editing a matching question (the pair label), and 32 for the figure editor (one labelled field per part), and 2 for a stimulus set (the heading for a range and for one question), and 3 for a set row of the form (its name, type and remove labels), and 2 for the count line of the bank, and 1 for the picture limit note, and 1 for the topic count of an Elemen card, and 1 for the topic found in a material, and 1 for removing a question kind, and 2 for the request summary (a row count, the allowance left after), and 1 for the grade shown when another is not ready yet, and 1 for no topic of the grade fitting a material, and 1 for the grade that has it, and 1 for the search hint, and 1 for the name of a help button, and 6 for the solver history (two counts, three filter labels, the page range), and 7 for the upload pop-up and folder panel (running and failed uploads, open, close, choose, manage and move a folder) less the folder trash button label, and 3 for the materials filter bar (searched words, two counts) less the old page label, and 4 for the assessment list (two counts, the search pill, the page range), and 1 for the toggle of an assessment section, and 1 for the tab with unsaved changes, and 3 for writing a question (remove option, remove statement, daily limit)", () => {
    const withArguments = Object.entries(id).filter(
      ([, v]) => icuArguments(v).length > 0,
    );
    expect(withArguments).toHaveLength(297);
  });

  it("has the auth error keys the auth module maps to", () => {
    expect(Object.keys(idMessages.auth.errors).sort()).toEqual([
      "generic",
      "oauthDenied",
      "unauthenticated",
    ]);
  });

  it("never calls a machine verdict benar anywhere in the Indonesian review, bank or beranda copy", () => {
    // "kebenaran" (in the disclaimer) is a different word and is allowed. The exceptions are the
    // teacher's own confirmations (Q7): the teacher, not the machine, vouches for the key.
    const allowed = idMessages.review.decision.overrideConfirm;
    expect(allowed).toBe("Saya sudah memeriksa; kunci jawaban benar");
    // Keeping the key of an own question: the button, and what the page says afterwards.
    const ownKey = [
      idMessages.review.own.check.keep,
      idMessages.review.own.check.confirmed,
    ];
    expect(ownKey).toEqual(["Kunci saya benar", "Anda sudah memastikan kunci ini benar"]);
    // A Benar/Salah question names its own two answers: these are the words on the paper, not a
    // verdict of the app.
    const answerWords = new Set([
      "review.complexChoice.true",
      "review.complexChoice.variant.true_false",
      "review.complexChoice.instruction",
      "review.edit.keyStatement.true_false",
      "review.edit.keyShort.true_false",
    ]);
    const strings = Object.entries(id)
      .filter(([key]) => /^(review|bank|beranda)\./.test(key) && !answerWords.has(key))
      .map(([, value]) => value);
    expect(strings.length).toBeGreaterThan(30);
    const vouched = strings.filter((text) => /\bbenar\b/i.test(text));
    expect(vouched.sort()).toEqual([allowed, ...ownKey].sort());
  });

  it("keeps the copy rules: no 'successfully', no 'please', no exclamation mark", () => {
    for (const [key, value] of Object.entries(en)) {
      expect(value, key).not.toMatch(/successfully|please /i);
      expect(value, key).not.toContain("!");
    }
    for (const [key, value] of Object.entries(id)) {
      expect(value, key).not.toContain("!");
    }
  });

  it("addresses the teacher as 'Anda' in the Indonesian catalog, never 'kamu' or its -mu forms (S-15)", () => {
    // The Stitch designs and the product voice use the polite "Anda". Whole words that merely end
    // in "mu" are ordinary Indonesian ("tamu" a guest, "ilmu" knowledge), not "kamu" with a clitic.
    const ENDS_IN_MU = new Set(["tamu", "ilmu"]);
    const informalWords = (text: string): string[] =>
      (text.match(/\b(?:kamu|kalian|engkau|dikau|kau|[a-z]+-?mu)\b/gi) ?? []).filter(
        (word) => !ENDS_IN_MU.has(word.toLowerCase()),
      );
    // The checker itself: clitics, hyphenated clitics and "kau" are caught, whole words are not.
    expect(informalWords("Ilmu bagi tamu, dan ilmunya")).toEqual([]);
    expect(informalWords("tanya-mu, akunmu, Kamu, kau, dikau")).toEqual([
      "tanya-mu",
      "akunmu",
      "Kamu",
      "kau",
      "dikau",
    ]);
    const offenders = Object.entries(id).flatMap(([key, value]) =>
      informalWords(value).map((word) => `${key}: ${word}`),
    );
    expect(offenders).toEqual([]);
    expect(Object.values(id).some((value) => /\bAnda\b/.test(value))).toBe(true);
  });

  it("writes the English catalog in sentence case", () => {
    // Only the curriculum name and the Times New Roman font name are exempt; the product name MitraMatika is a single word.
    const strip = (text: string): string =>
      text.replace(/Kurikulum Merdeka|Times New Roman/g, "x").replace(/\{[^}]*\}/g, "x");
    for (const [key, value] of Object.entries(en)) {
      const text = strip(value);
      expect(/\b[A-Z][a-z]+\b(?:\s+[A-Z][a-z]+\b)+/.test(text), `${key}: ${value}`).toBe(
        false,
      );
      // ALL CAPS words, except roman numerals (grade levels), the SPLDV acronym and the logo file
      // formats, the export formats, the material formats and OCR.
      const caps = (text.match(/\b[A-Z]{3,}\b/g) ?? []).filter(
        (word) =>
          !/^[IVX]+$/.test(word) &&
          ![
            "SPLDV",
            "PNG",
            "JPG",
            "JPEG",
            "SVG",
            "PDF",
            "ZIP",
            "DOCX",
            "OCR",
            "AWS",
            "LOTS",
            "MOTS",
            "HOTS",
          ].includes(word),
      );
      expect(caps, key).toEqual([]);
    }
  });

  it("keeps English labels in fixed-width spots within 1.6x of the Indonesian ones", () => {
    const fixed = Object.keys(id).filter((key) => key.startsWith("nav."));
    expect(fixed.length).toBeGreaterThan(5);
    for (const key of fixed) {
      expect(
        en[key].length / id[key].length,
        `${key}: ${en[key]} / ${id[key]}`,
      ).toBeLessThanOrEqual(1.6);
    }
  });
});
