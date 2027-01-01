// The form of a question that is still being written, one shape for every type.
import {
  MATCHING_LIMITS,
  OPTION_LABELS,
  responseLabel,
  type ComplexVariant,
  type EnabledQuestionType,
  type OptionLabel,
} from "@/lib/question-types";
import { COMPLEX_EDIT_LIMITS, type EditFormValues } from "../schema/edit-input";

// No key is marked until the teacher marks one: a silent "A" would be a wrong key.
const NO_KEY = "" as OptionLabel;

const blankOptions = () => OPTION_LABELS.map((label) => ({ label, textMd: "" }));
export const blankStatement = () => ({ textMd: "", correct: false });
export const minStatements = (variant: ComplexVariant) =>
  variant === "multi_select"
    ? COMPLEX_EDIT_LIMITS.minOptions
    : COMPLEX_EDIT_LIMITS.minStatements;

/** What a change of type keeps. */
export type Kept = Partial<
  Pick<
    EditFormValues,
    "stemMd" | "explanationMd" | "steps" | "level" | "unit" | "answerRules"
  >
>;

export function blankQuestion(
  type: EnabledQuestionType,
  variant: ComplexVariant = "true_false",
  kept: Kept = {},
): EditFormValues {
  const common: EditFormValues = {
    stemMd: kept.stemMd ?? "",
    options: [],
    correctLabel: "A",
    answerDisplayMd: "",
    explanationMd: kept.explanationMd ?? "",
    steps: kept.steps ?? [],
    level: kept.level ?? "",
  };
  // Only the two written types have a unit and an answer rule.
  const written = {
    unit: kept.unit ?? "",
    ...(kept.answerRules ? { answerRules: kept.answerRules } : {}),
  };
  switch (type) {
    case "multiple_choice":
      return { ...common, options: blankOptions(), correctLabel: NO_KEY };
    case "two_tier":
      return {
        ...common,
        type,
        options: blankOptions(),
        correctLabel: NO_KEY,
        reasonOptions: blankOptions(),
        reasonLabel: NO_KEY,
      };
    case "short_answer":
      return { ...common, type, accepted: "", ...written };
    case "essay":
      return { ...common, type, keyPoints: "", ...written };
    case "complex_choice":
      return {
        ...common,
        type,
        variant,
        statements: Array.from({ length: minStatements(variant) }, blankStatement),
      };
    case "matching":
      return {
        ...common,
        type,
        premises: Array.from({ length: MATCHING_LIMITS.minPremises }, (_, i) => ({
          textMd: "",
          response: responseLabel(i),
        })),
        responses: Array.from(
          { length: MATCHING_LIMITS.minPremises + MATCHING_LIMITS.minExtras },
          () => ({ textMd: "" }),
        ),
      };
  }
}
