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

/** A question that speaks of rounding itself. */
export const ROUNDED = /bulatkan|pembulatan|\bterdekat\b/i;

const precision = (places: number) =>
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

/** What the key states; `unit` is the question's unit, if it has one. */
export function keyRuleSentence(
  rules: AnswerRules | null,
  unit?: string | null,
): string | null {
  if (!rules) return null;
  const exactness = exactnessSentence(rules.exactness);
  if (!unit?.trim()) return exactness;
  const required = rules.unit === "required" ? "wajib" : "tidak wajib";
  return `${exactness} Satuan ${required} ditulis.`;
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
