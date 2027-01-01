// What the answer rule control holds while a teacher fills it in, and the rule it stands for.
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
