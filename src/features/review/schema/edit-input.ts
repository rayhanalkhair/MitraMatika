import { z } from "zod";
import {
  COGNITIVE_LEVELS,
  COMPLEX_VARIANTS,
  ESSAY_LIMITS,
  MATCHING_LIMITS,
  OPTION_LABELS,
  responseLabel,
  type CognitiveLevel,
  type ComplexVariant,
  type OptionLabel,
} from "@/lib/question-types";
import {
  answerRulesValueSchema,
  toAnswerRules,
  type AnswerRulesValue,
} from "@/components/forms/answer-rules-form";
import { answerRulesSchema, type AnswerRules } from "@/lib/answer-rules";
import { asTyped, PLAIN_MATH_MAX, withPlainMath } from "@/lib/math/plain-math";

export type { OptionLabel };

// The same limits as LENGTH_LIMITS in the generation structural checks (a test keeps them equal).
// Written out here because this file is shared with the editor, a client component, and the
// generation index pulls in the database schema.
export const EDIT_LIMITS = {
  stem: 1_200,
  option: 300,
  explanation: 2_000,
  step: 500,
  maxSteps: 12,
} as const;

// The same limits as SHORT_ANSWER_LIMITS of the structural checks (a test keeps them equal).
export const SHORT_EDIT_LIMITS = {
  answer: 300,
  accepted: 100,
  maxAccepted: 6,
  unit: 40,
} as const;

/** What the teacher can change on an isian singkat. The machine answer is never typed. */
export interface ShortAnswerEditInput {
  type: "short_answer";
  stemMd: string;
  answerDisplayMd: string;
  // "" for no unit.
  unit: string;
  accepted: string[];
  explanationMd: string;
  steps: string[];
  level?: CognitiveLevel | null;
  // null for no rule. Left out, the stored rule stays.
  answerRules?: AnswerRules | null;
}

/** What the teacher can change on a PG kompleks. The answer follows from the keys. */
export interface ComplexChoiceEditInput {
  type: "complex_choice";
  variant: ComplexVariant;
  stemMd: string;
  statements: { textMd: string; correct: boolean }[];
  explanationMd: string;
  steps: string[];
  level?: CognitiveLevel | null;
}

/** What the teacher can change on an uraian. The final result is never typed. */
export interface EssayEditInput {
  type: "essay";
  stemMd: string;
  /** The model answer. */
  answerDisplayMd: string;
  keyPoints: string[];
  explanationMd: string;
  steps: string[];
  level?: CognitiveLevel | null;
  // "" for no unit. Left out, the stored unit stays.
  unit?: string;
  answerRules?: AnswerRules | null;
}

/** What the teacher can change on a two-tier question: the options and the reasons. */
export interface TwoTierEditInput {
  type: "two_tier";
  stemMd: string;
  options: { label: OptionLabel; textMd: string }[];
  correctLabel: OptionLabel;
  reasonOptions: { label: OptionLabel; textMd: string }[];
  reasonLabel: OptionLabel;
  answerDisplayMd: string;
  explanationMd: string;
  steps: string[];
  level?: CognitiveLevel | null;
}

/** What the teacher can change on a menjodohkan. The answer follows from the pairs. */
export interface MatchingEditInput {
  type: "matching";
  stemMd: string;
  /** Each premise with the letter of its response. */
  premises: { textMd: string; response: string }[];
  responses: { textMd: string }[];
  explanationMd: string;
  steps: string[];
  level?: CognitiveLevel | null;
}

export type EditInput =
  | McEditInput
  | ShortAnswerEditInput
  | ComplexChoiceEditInput
  | EssayEditInput
  | MatchingEditInput
  | TwoTierEditInput;

/** What the teacher can change on a question. The machine answer and the claims are never typed. */
export interface McEditInput {
  stemMd: string;
  options: { label: OptionLabel; textMd: string }[];
  correctLabel: OptionLabel;
  answerDisplayMd: string;
  explanationMd: string;
  steps: string[];
  // The thinking level; null for none. Left out, the stored level stays.
  level?: CognitiveLevel | null;
  // Only the other types name theirs.
  type?: undefined;
}

const label = z.enum(OPTION_LABELS);
const text = (max: number) => z.string().trim().min(1).max(max);

// The text fields both schemas share.
const fields = {
  stemMd: text(EDIT_LIMITS.stem),
  options: z
    .array(z.object({ label, textMd: text(EDIT_LIMITS.option) }))
    .length(4)
    // Always A, B, C, D in that order: the form sends them so, a crafted request may not reorder.
    .refine((options) => options.every((option, i) => option.label === "ABCD"[i])),
  correctLabel: label,
  answerDisplayMd: text(EDIT_LIMITS.option),
  explanationMd: text(EDIT_LIMITS.explanation),
};

// What the form's select holds: "" is no level.
const formLevel = z
  .enum(["", ...COGNITIVE_LEVELS])
  .transform((level) => (level === "" ? null : level));

const level = z.enum(COGNITIVE_LEVELS).nullable().optional();
// Blank steps are dropped before the limits are checked.
const storedSteps = z
  // Blank lines count here, so the cap is generous but bounded.
  .array(z.string())
  .max(EDIT_LIMITS.maxSteps * 4)
  .transform((steps) => steps.map((step) => step.trim()).filter((step) => step !== ""))
  .pipe(z.array(z.string().max(EDIT_LIMITS.step)).max(EDIT_LIMITS.maxSteps));
const formSteps = z
  .array(z.object({ textMd: z.string().trim().max(EDIT_LIMITS.step) }))
  .max(EDIT_LIMITS.maxSteps * 4)
  .transform((rows) => rows.map((row) => row.textMd).filter((step) => step !== ""))
  .pipe(z.array(z.string()).max(EDIT_LIMITS.maxSteps));

const unit = z.string().trim().max(SHORT_EDIT_LIMITS.unit);
const answerRules = answerRulesSchema.nullable().optional();

const shortFields = {
  type: z.literal("short_answer"),
  stemMd: fields.stemMd,
  answerDisplayMd: text(SHORT_EDIT_LIMITS.answer),
  unit,
  explanationMd: fields.explanationMd,
  answerRules,
};
const acceptedList = z
  .array(z.string().max(SHORT_EDIT_LIMITS.accepted))
  .max(SHORT_EDIT_LIMITS.maxAccepted);
const splitAccepted = (value: string) =>
  value
    .split(";")
    .map((form) => form.trim())
    .filter((form) => form !== "");

// The same limits as COMPLEX_LIMITS of the structural checks (a test keeps them equal).
export const COMPLEX_EDIT_LIMITS = {
  max: 5,
  minOptions: 4,
  minStatements: 3,
  minCorrect: 2,
} as const;

const complexFields = {
  type: z.literal("complex_choice"),
  variant: z.enum(COMPLEX_VARIANTS),
  stemMd: fields.stemMd,
  statements: z
    .array(z.object({ textMd: text(EDIT_LIMITS.option), correct: z.boolean() }))
    .max(COMPLEX_EDIT_LIMITS.max),
  explanationMd: fields.explanationMd,
};

// The count of the variant, and two right options to choose on a multi_select.
function checkStatements(
  value: { variant: ComplexVariant; statements: { correct: boolean }[] },
  ctx: z.RefinementCtx,
) {
  const multi = value.variant === "multi_select";
  const min = multi ? COMPLEX_EDIT_LIMITS.minOptions : COMPLEX_EDIT_LIMITS.minStatements;
  const right = value.statements.filter((s) => s.correct).length;
  if (
    value.statements.length < min ||
    (multi && right < COMPLEX_EDIT_LIMITS.minCorrect)
  ) {
    ctx.addIssue({ code: "custom", path: ["statements"], message: "count" });
  }
}

const matchingFields = {
  type: z.literal("matching"),
  stemMd: fields.stemMd,
  premises: z
    .array(z.object({ textMd: text(EDIT_LIMITS.option), response: z.string() }))
    .min(MATCHING_LIMITS.minPremises)
    .max(MATCHING_LIMITS.maxPremises),
  responses: z
    .array(z.object({ textMd: text(EDIT_LIMITS.option) }))
    .max(MATCHING_LIMITS.maxPremises + MATCHING_LIMITS.maxExtras),
  explanationMd: fields.explanationMd,
};

// One response for each premise, and no response twice.
function checkPairs(
  value: { premises: { response: string }[]; responses: unknown[] },
  ctx: z.RefinementCtx,
) {
  const letters = new Set(value.responses.map((_, i) => responseLabel(i)));
  const picked = value.premises.map((premise) => premise.response);
  if (
    new Set(picked).size !== picked.length ||
    !picked.every((letter) => letters.has(letter))
  ) {
    ctx.addIssue({ code: "custom", path: ["premises"], message: "pairs" });
  }
}

const essayFields = {
  type: z.literal("essay"),
  stemMd: fields.stemMd,
  answerDisplayMd: text(ESSAY_LIMITS.answer),
  explanationMd: fields.explanationMd,
  unit: unit.optional(),
  answerRules,
};
const keyPointList = z
  .array(text(ESSAY_LIMITS.keyPoint))
  .min(ESSAY_LIMITS.minKeyPoints)
  .max(ESSAY_LIMITS.maxKeyPoints);
// One point per line in the form; blank lines do not count.
const splitKeyPoints = (value: string) =>
  value
    .split("\n")
    .map((point) => point.trim())
    .filter((point) => point !== "");

const twoTierFields = {
  type: z.literal("two_tier"),
  ...fields,
  reasonOptions: fields.options,
  reasonLabel: label,
};

/** What the service stores: the steps are plain strings. */
export const editInputSchema = z.object({ ...fields, level, steps: storedSteps });
export const shortAnswerEditInputSchema = z.object({
  ...shortFields,
  accepted: acceptedList,
  level,
  steps: storedSteps,
});

export const complexChoiceEditInputSchema = z
  .object({ ...complexFields, level, steps: storedSteps })
  .superRefine(checkStatements);

export const matchingEditInputSchema = z
  .object({ ...matchingFields, level, steps: storedSteps })
  .superRefine(checkPairs);

export const essayEditInputSchema = z.object({
  ...essayFields,
  keyPoints: keyPointList,
  level,
  steps: storedSteps,
});

export const twoTierEditInputSchema = z.object({
  ...twoTierFields,
  level,
  steps: storedSteps,
});

// The forms hold what the rule control holds. Left out while the teacher has not touched it.
const formRules = answerRulesValueSchema
  .transform((value, ctx) => {
    const rules = toAnswerRules(value);
    if (rules !== "invalidAmount") return rules;
    ctx.addIssue({ code: "custom", path: ["amount"], message: rules });
    return z.NEVER;
  })
  .optional();

// The forms, for either rule about the Pembahasan.
function formSchemas(explanationMd: z.ZodString) {
  const level = formLevel.optional();
  const steps = formSteps;
  return {
    multiple_choice: z.object({ ...fields, explanationMd, level, steps }),
    // The other accepted forms are typed in one field, separated by semicolons ("0,5; 50%").
    short_answer: z.object({
      ...shortFields,
      explanationMd,
      accepted: z.string().transform(splitAccepted).pipe(acceptedList),
      answerRules: formRules,
      level,
      steps,
    }),
    complex_choice: z
      .object({ ...complexFields, explanationMd, level, steps })
      .superRefine(checkStatements),
    matching: z
      .object({ ...matchingFields, explanationMd, level, steps })
      .superRefine(checkPairs),
    // A refused point is reported on the one field that holds them all.
    essay: z.object({
      ...essayFields,
      explanationMd,
      keyPoints: z
        .string()
        .refine((value) => keyPointList.safeParse(splitKeyPoints(value)).success)
        .transform(splitKeyPoints),
      answerRules: formRules,
      level,
      steps,
    }),
    two_tier: z.object({ ...twoTierFields, explanationMd, level, steps }),
  };
}

const generatedForms = formSchemas(fields.explanationMd);
// An own question may leave the Pembahasan empty.
const ownForms = formSchemas(z.string().trim().max(EDIT_LIMITS.explanation));

/**
 * What the editor form holds: the same fields with the steps as rows (`{ textMd }`, so each row
 * is a field of its own). It parses to an EditInput by the same rules (a step's own length is
 * checked on the row, before blank rows are dropped, so its path is the row's `steps.1.textMd`).
 * The form and the Server Action both parse with it.
 */
export const {
  multiple_choice: editFormSchema,
  short_answer: shortAnswerEditFormSchema,
  complex_choice: complexChoiceEditFormSchema,
  matching: matchingEditFormSchema,
  essay: essayEditFormSchema,
  two_tier: twoTierEditFormSchema,
} = generatedForms;

const typeNamed = (raw: unknown) => (raw as { type?: unknown } | null)?.type;

// The fields an own question is typed in plain maths in. The unit stays as typed, since answers
// are compared with it.
const TEXT_FIELDS = [
  "stemMd",
  "answerDisplayMd",
  "accepted",
  "keyPoints",
  "explanationMd",
];
// Each list with the most rows its schema accepts.
const ROW_LIMITS = {
  options: OPTION_LABELS.length,
  reasonOptions: OPTION_LABELS.length,
  statements: COMPLEX_EDIT_LIMITS.max,
  premises: MATCHING_LIMITS.maxPremises,
  responses: MATCHING_LIMITS.maxPremises + MATCHING_LIMITS.maxExtras,
  steps: EDIT_LIMITS.maxSteps * 4,
};

// The content with every such text rewritten. What is not text, or too long to be accepted, is
// left as it is for the schema to refuse: the texts are read before their limits are checked.
function mapTexts(
  content: Record<string, unknown>,
  change: (text: string) => string,
): Record<string, unknown> {
  const one = (value: unknown) =>
    typeof value === "string" && value.length <= PLAIN_MATH_MAX ? change(value) : value;
  const out = { ...content };
  for (const name of TEXT_FIELDS) {
    if (name in out) out[name] = one(out[name]);
  }
  for (const [name, limit] of Object.entries(ROW_LIMITS)) {
    const rows = out[name];
    if (Array.isArray(rows) && rows.length <= limit) {
      out[name] = rows.map((row: unknown) =>
        row && typeof row === "object"
          ? { ...row, textMd: one((row as { textMd?: unknown }).textMd) }
          : row,
      );
    }
  }
  return out;
}

/** A stored own question in the editor's form, with its texts as the teacher typed them. */
export const asTypedForm = (form: EditFormValues): EditFormValues =>
  mapTexts(
    form as unknown as Record<string, unknown>,
    asTyped,
  ) as unknown as EditFormValues;

/**
 * An own question is typed in plain maths, and a choice has no final answer of its own: it is the
 * text of the marked option.
 */
function ownContent(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const content = mapTexts(raw as Record<string, unknown>, withPlainMath);
  if (content.type === undefined || content.type === "two_tier") {
    const options: unknown[] = Array.isArray(content.options) ? content.options : [];
    const marked = (options as ({ label?: unknown; textMd?: unknown } | null)[]).find(
      (option) => option?.label === content.correctLabel,
    );
    content.answerDisplayMd = marked?.textMd ?? "";
  }
  return content;
}

/** The form schema for what the editor sent: by the type it names, else multiple choice. */
export function editFormSchemaFor(raw: unknown, own = false) {
  const forms = own ? ownForms : generatedForms;
  const type = typeNamed(raw);
  const form =
    type === "short_answer" ||
    type === "complex_choice" ||
    type === "essay" ||
    type === "matching" ||
    type === "two_tier"
      ? forms[type]
      : forms.multiple_choice;
  // The same input as the form itself: the step before it only rewrites its texts.
  return own ? (z.preprocess(ownContent, form) as unknown as typeof form) : form;
}

/**
 * The values of the editor form (what it holds before it is parsed). One shape for every type:
 * a multiple-choice question has options and a key, an isian singkat names its type and has the
 * accepted forms and the unit. An uraian has the unit too.
 */
export interface EditFormValues extends Omit<z.input<typeof editFormSchema>, "options"> {
  type?: "short_answer" | "complex_choice" | "essay" | "matching" | "two_tier";
  premises?: { textMd: string; response: string }[];
  responses?: { textMd: string }[];
  reasonOptions?: { label: OptionLabel; textMd: string }[];
  reasonLabel?: OptionLabel;
  keyPoints?: string;
  variant?: ComplexVariant;
  statements?: { textMd: string; correct: boolean }[];
  options: { label: OptionLabel; textMd: string }[];
  accepted?: string;
  unit?: string;
  answerRules?: AnswerRulesValue;
  /** The figure editor's values, in the order of `figureFields`; a check is a boolean. */
  figure?: { values: (string | boolean)[]; removed: boolean };
}

export type ParsedEditInput =
  { ok: true; value: EditInput } | { ok: false; fields: string[] };

/** Field paths of what is wrong, e.g. "stemMd" or "options.2.textMd"; empty when not an object. */
export function parseEditInput(raw: unknown): ParsedEditInput {
  const schema =
    typeNamed(raw) === "short_answer"
      ? shortAnswerEditInputSchema
      : typeNamed(raw) === "complex_choice"
        ? complexChoiceEditInputSchema
        : typeNamed(raw) === "essay"
          ? essayEditInputSchema
          : typeNamed(raw) === "matching"
            ? matchingEditInputSchema
            : typeNamed(raw) === "two_tier"
              ? twoTierEditInputSchema
              : editInputSchema;
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const fields = new Set<string>();
  for (const issue of parsed.error.issues) {
    if (issue.path.length > 0) fields.add(issue.path.join("."));
  }
  return { ok: false, fields: [...fields] };
}
