// Nothing makes a model's computation say what its statement says. It counts only when the value it
// was computed against is the statement's answer, the whole of what it ends in; a value that is only
// a part of that, or one of the givens, leaves the statement to the second solve.
import { evaluateNumber, parseNumber } from "@/features/verification";
import type { ComplexStatement } from "./complex-choice-schema";
import { parseQuantity, plain } from "./quantity";

type Check = NonNullable<ComplexStatement["check"]>;

const close = (a: number, b: number) =>
  Math.abs(a - b) <= 1e-9 * Math.max(Math.abs(a), Math.abs(b));

// The statement's notation brought down to plain text and numbers; "{,}" is the decimal comma.
const notation = (text: string) =>
  // `plain` leaves a space after the minus of a fraction, and takes the one after a square.
  plain(text.replace(/\{,\}/g, ","))
    .replace(/(^|[A-Za-z:=<>≤≥] )- (?=\d)/g, "$1-")
    .replace(/(\^[23])(?=[A-Za-z]{2})/g, "$1 ");

const NUMBER = String.raw`-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?:\/\d+)?`;
const SCIENTIFIC = String.raw`(-?\d+(?:,\d+)?)\s*(?:\\times|\\cdot|×)\s*10\^\{?(-?\d+)\}?`;
// What may follow the answer: a percent or degree sign, units it is measured in and the full stop.
// Any other word after it means the statement goes on to say something about the number.
const UNITS =
  "mm|cm|dm|km|m|mg|kg|g|gram|ton|ml|l|liter|detik|menit|jam|hari|minggu|bulan|tahun|orang|siswa|" +
  "anak|buah|butir|lembar|halaman|ekor|buku|pensil|derajat|rupiah|meter|persegi|kubik|satuan|per";
const UNIT_TAIL = String.raw`(?:\s*(?:%|°C?)|\s*(?:${UNITS})(?:\^[23])?(?![A-Za-z])|\/[A-Za-z]+(?:\^[23])?|,-)*[\s.!]*$`;
const ENDING = new RegExp(`(?:${SCIENTIFIC}|(${NUMBER}(?:\\s*%)?))(?=${UNIT_TAIL})`);

// Each way of saying "this is the number", with the relation it says. A check whose relation is
// another one is not about the statement.
const SIGNS: readonly [RegExp, string][] = [
  [/(?:≥|\\geq?)$/, ">="],
  [/(?:≤|\\leq?)$/, "<="],
  [/(?:≠|\\neq?)$/, "!="],
  [/=$/, "="],
  [/>$/, ">"],
  [/<$/, "<"],
];
const OR_EQUAL = "(?: atau sama dengan)";
const PHRASES: readonly [RegExp, string][] = [
  [new RegExp(`\\b(?:lebih dari|lebih besar dari)${OR_EQUAL}$`, "i"), ">="],
  [new RegExp(`\\b(?:kurang dari|lebih kecil dari)${OR_EQUAL}$`, "i"), "<="],
  [/\b(?:lebih dari|lebih besar dari|di atas)$/i, ">"],
  [/\b(?:kurang dari|lebih kecil dari|di bawah)$/i, "<"],
  [/\b(?:minimal|paling sedikit|setidaknya)$/i, ">="],
  [/\b(?:maksimal|paling banyak)$/i, "<="],
];
// An earlier answer joined to this one: "x = 2 atau x = 5".
const LISTED = /[=<>≤≥][^=<>≤≥]*\d.*(?:\b(?:atau|dan|serta)\b|;|,(?!\d))/;
// The words that say "this is the answer": a copula, or what is being asked with its "-nya".
const COPULA =
  /\b(?:adalah|ialah|yaitu|yakni|sebesar|bernilai|menjadi|sama dengan|seharga|senilai|setinggi|sepanjang|selebar|sejauh|seluas|sebanyak|seberat|selama):?$/i;
const ANSWER_WORD =
  /\b(?:hasil|nilai|jumlah|selisih|keliling|luas|volume|panjang|lebar|tinggi|harga|massa|berat|kecepatan|jarak|waktu|suhu|peluang|diskon|rata-rata|median|modus|gradien|penyelesaian|akar|sederhana|banyak|total|keuntungan|kerugian|diagonal|diameter|jari-jari|usia|umur|uang|bunga|tabungan)(?:an)?nya:?$|\bbentuk sederhananya$/i;
const DENIED = /\b(?:bukan|tidak|tak)\b/i;
// What follows one of these is a condition of the statement, not what it says.
const CONDITION = /\b(?:jika|bila|apabila|ketika|karena)\b/i;
const THEN = /\b(?:maka|sehingga|jadi)\b/i;

// Whether what follows `head` is what the statement asserts, in the way `relation` compares it:
// nothing comes before it, a relation sign, a comparing phrase, or a copula. After anything else
// (an operator, a comma, "akar", "sekitar", a condition) the number is only part of the statement.
function leadsToAnswer(head: string, relation: string): boolean {
  const before = head
    .trim()
    .replace(/\bRp\.?$/i, "")
    .trim();
  const clause = before.split(THEN).at(-1) ?? "";
  if (CONDITION.test(clause)) return false;
  if (DENIED.test(before)) {
    return relation === "!=" && /(?:bukan|tidak sama dengan)$/i.test(before);
  }
  if (before === "") return true;
  const phrase = PHRASES.find(([words]) => words.test(before));
  if (phrase) return relation === phrase[1];
  const sign = SIGNS.find(([mark]) => mark.test(before));
  if (sign) return relation === sign[1] && !LISTED.test(clause);
  return relation === "=" && (COPULA.test(before) || ANSWER_WORD.test(before));
}

// The number a statement asserts: the one it ends in, read the Indonesian way (comma for
// decimals, dot for thousands). Null when it ends in no single number.
function answerNumber(text: string, relation: string): number | null {
  const source = notation(text);
  const ending = ENDING.exec(source);
  if (!ending || !leadsToAnswer(source.slice(0, ending.index), relation)) return null;
  // Absent groups are undefined, whatever the type says.
  const [, mantissa, exponent, written] = ending as (string | undefined)[];
  if (written !== undefined) return parseNumber(written.replace(/\s/g, ""));
  const scientific = (parseNumber(mantissa ?? "") ?? Number.NaN) * 10 ** Number(exponent);
  return Number.isFinite(scientific) ? scientific : null;
}

// An algebraic value has no number to look for: the statement must end in its writing.
const squeeze = (text: string) => notation(text).replace(/[\s*{}\\]/g, "");

function endsInExpression(text: string, value: string, relation: string): boolean {
  const source = notation(text).replace(/[\s.!]+$/, "");
  const wanted = squeeze(value);
  for (let start = source.length - 1; start >= 0; start -= 1) {
    const rest = squeeze(source.slice(start));
    if (rest.length > wanted.length) return false;
    if (rest === wanted && leadsToAnswer(source.slice(0, start), relation)) {
      return true;
    }
  }
  return false;
}

/** The check as it is stored, its value in machine syntax; undefined when it is not about `text`. */
export function checkAbout(text: string, check: Check | undefined): Check | undefined {
  if (check === undefined) return undefined;
  const relation = check.relation ?? "=";
  if (check.variables !== undefined) {
    return endsInExpression(text, check.value, relation) ? check : undefined;
  }
  // "1.125" is a decimal to a machine and a thousand to a teacher: the statement decides.
  const machine = /[,%]/.test(check.value) ? null : evaluateNumber(check.value);
  const written = parseNumber(check.value);
  const named = answerNumber(text, relation);
  if (named === null) return undefined;
  const value = [machine, written].find(
    (reading): reading is number => reading !== null && close(named, reading),
  );
  if (value === undefined) return undefined;
  return value === machine ? check : { ...check, value: String(value) };
}

/**
 * The check of a menjodohkan pair, where the response is the whole answer: it counts only when
 * the response is that one value (with its unit) or that one expression. A response that merely
 * names it, such as a point or an equation, is left to the second solve.
 */
export function checkGives(text: string, check: Check | undefined): Check | undefined {
  const kept = checkAbout(text, check);
  if (kept === undefined) return undefined;
  if (kept.variables !== undefined) {
    return squeeze(text) === squeeze(kept.value) ? kept : undefined;
  }
  // "{,}" is the LaTeX decimal comma.
  const quantity = parseQuantity(text.replace(/\{,\}/g, ","));
  const value = /[,%]/.test(kept.value)
    ? parseNumber(kept.value)
    : evaluateNumber(kept.value);
  return quantity !== null && value !== null && close(value, quantity.value)
    ? kept
    : undefined;
}
