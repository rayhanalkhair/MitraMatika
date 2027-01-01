// How exact an answer must be and whether its unit counts, as stored on a question version and
// printed. Safe for the client. Paper and key are always Indonesian, like the other print texts.
import { z } from "zod";

const AMOUNT = /^\d+(\.\d+)?$/;

// A dot decimal in storage; screen and paper write a comma.
const amount = z
  .string()
  .max(12)
  .regex(AMOUNT)
  .refine((text) => Number(text) > 0);

export const answerRulesSchema = z.object({
  exactness: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("exact") }),
    z.object({
      kind: z.literal("round"),
      places: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    }),
    z.object({ kind: z.literal("tolerance"), amount }),
  ]),
  unit: z.enum(["required", "optional"]),
});

export type AnswerRules = z.infer<typeof answerRulesSchema>;
export type Exactness = AnswerRules["exactness"];

export const DEFAULT_ANSWER_RULES: AnswerRules = {
  exactness: { kind: "exact" },
  unit: "required",
};

/** A stored value as a rule; anything unreadable is no rule. */
export function parseAnswerRules(raw: unknown): AnswerRules | null {
  const parsed = answerRulesSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** A typed amount as it is stored: "0,5" as "0.5", "1.000" as "1000"; null when it is none. */
export function readAmount(text: string): string | null {
  const typed = text.trim();
  // A dot before groups of three separates thousands; on its own it is a decimal point.
  const plain = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(typed)
    ? typed.replaceAll(".", "")
    : typed;
  const stored = plain.replace(",", ".").replace(/^0+(?=\d)/, "");
  return amount.safeParse(stored).success ? stored : null;
}

/** A question that speaks of rounding itself. */
export const ROUNDED = /bulatkan|pembulatan|\bterdekat\b/i;

export type Places = 0 | 1 | 2 | 3;

// "dua angka di belakang koma", "2 desimal", "perseratusan terdekat".
const statedAs = (count: string, nearest: string) =>
  new RegExp(
    `\\b(?:${count})\\$?\\s+(?:(?:angka|tempat|digit)\\s+)?` +
      `(?:desimal|(?:di\\s+)?belakang\\s+(?:tanda\\s+)?koma)\\b` +
      `|\\b(?:se)?${nearest}(?:an)?\\s+terdekat\\b`,
    "i",
  );
// By the number of decimals.
const STATED = [
  /\b(?:satuan|bilangan\s+(?:bulat|cacah))\s+terdekat\b/i,
  statedAs("satu|1", "persepuluh"),
  statedAs("dua|2", "perseratus"),
  statedAs("tiga|3", "perseribu"),
];

/**
 * The decimals a question tells students to round to; null when it says nothing, something else
 * ("puluhan terdekat") or more than one thing. `texts` are its stem and stimulus.
 */
export function statedPlaces(...texts: (string | null | undefined)[]): Places | null {
  const text = texts.filter(Boolean).join("\n");
  if (!ROUNDED.test(text)) return null;
  const found = STATED.flatMap((pattern, places) => (pattern.test(text) ? [places] : []));
  return found.length === 1 ? (found[0] as Places) : null;
}

/** How far an answer is rounded, in words. */
export const precision = (places: number) =>
  places === 0 ? "ke satuan terdekat" : `sampai ${String(places)} desimal`;

function exactnessSentence(exactness: Exactness): string {
  switch (exactness.kind) {
    case "exact":
      return "Jawaban harus tepat.";
    case "round":
      return `Dibulatkan ${precision(exactness.places)}.`;
    case "tolerance":
      return `Boleh selisih sampai ${exactness.amount.replace(".", ",")}.`;
  }
}

/** A unit in plain text ("cm²"); empty when only a formula can show it. */
function unitWords(unit: string): string {
  const text = unit
    .replace(/\\(?:text|mathrm)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\^\s*\{?\s*\\circ\s*\}?/g, "°")
    .replace(/\^\s*\{?\s*2\s*\}?(?!\d)/g, "²")
    .replace(/\^\s*\{?\s*3\s*\}?(?!\d)/g, "³")
    .replace(/\\%/g, "%")
    .replace(/\\[,;:! ]|[$~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /[\\{}^_]/.test(text) ? "" : text;
}

/** What the key states; `unit` is the question's unit, if it has one. */
export function keyRuleSentence(
  rules: AnswerRules | null,
  unit?: string | null,
): string | null {
  if (!rules) return null;
  const exactness = exactnessSentence(rules.exactness);
  if (!unit?.trim()) return exactness;
  if (rules.unit === "optional") return `${exactness} Satuan tidak wajib ditulis.`;
  // The paper asks for the unit without naming it, so the key does.
  const name = unitWords(unit);
  return `${exactness} Satuan wajib ditulis${name ? `: ${name}` : ""}.`;
}

/** The line the student paper adds under a question; `texts` are its stem and stimulus. */
export function paperRoundingSentence(
  rules: AnswerRules | null,
  ...texts: (string | null | undefined)[]
): string | null {
  if (rules?.exactness.kind !== "round") return null;
  if (texts.some((text) => text && ROUNDED.test(text))) return null;
  return `Bulatkan ${precision(rules.exactness.places)}.`;
}

/** What replaces the unit on the answer line of an isian singkat. */
export function paperUnitNote(
  rules: AnswerRules | null,
  unit?: string | null,
): string | null {
  return rules?.unit === "required" && unit?.trim() ? "(tulis satuannya)" : null;
}
