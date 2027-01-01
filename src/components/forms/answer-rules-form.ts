// What the answer rule control holds while a teacher fills it in, and the rule it stands for.
import { z } from "zod";
import {
  readAmount,
  type AnswerRules,
  type Exactness,
  type Places,
} from "@/lib/answer-rules";

export interface AnswerRulesValue {
  kind: Exactness["kind"] | "none";
  // Both stay filled under another kind, so a teacher can look around and come back.
  places: Places;
  amount: string;
  unit: AnswerRules["unit"];
}

export const answerRulesValueSchema: z.ZodType<AnswerRulesValue> = z.object({
  kind: z.enum(["exact", "round", "tolerance", "none"]),
  places: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  amount: z.string(),
  unit: z.enum(["required", "optional"]),
});

export function toAnswerRulesValue(rules: AnswerRules | null): AnswerRulesValue {
  const exactness = rules?.exactness;
  return {
    kind: exactness?.kind ?? "none",
    places: exactness?.kind === "round" ? exactness.places : 2,
    amount: exactness?.kind === "tolerance" ? exactness.amount.replace(".", ",") : "",
    unit: rules?.unit ?? "required",
  };
}

export function toAnswerRules({
  kind,
  places,
  amount,
  unit,
}: AnswerRulesValue): AnswerRules | null | "invalidAmount" {
  switch (kind) {
    case "none":
      return null;
    case "exact":
      return { exactness: { kind }, unit };
    case "round":
      return { exactness: { kind, places }, unit };
    case "tolerance": {
      const stored = readAmount(amount);
      return stored === null
        ? "invalidAmount"
        : { exactness: { kind, amount: stored }, unit };
    }
  }
}
