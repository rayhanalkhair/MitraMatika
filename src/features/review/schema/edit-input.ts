import { z } from "zod";
import {
  COGNITIVE_LEVELS,
  OPTION_LABELS,
  type CognitiveLevel,
  type OptionLabel,
} from "@/lib/question-types";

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
}

export type EditInput = McEditInput | ShortAnswerEditInput;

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

const shortFields = {
  type: z.literal("short_answer"),
  stemMd: fields.stemMd,
  answerDisplayMd: text(SHORT_EDIT_LIMITS.answer),
  unit: z.string().trim().max(SHORT_EDIT_LIMITS.unit),
  explanationMd: fields.explanationMd,
};
const acceptedList = z
  .array(z.string().max(SHORT_EDIT_LIMITS.accepted))
  .max(SHORT_EDIT_LIMITS.maxAccepted);
const splitAccepted = (value: string) =>
  value
    .split(";")
    .map((form) => form.trim())
    .filter((form) => form !== "");

/** What the service stores: the steps are plain strings. */
export const editInputSchema = z.object({ ...fields, level, steps: storedSteps });
export const shortAnswerEditInputSchema = z.object({
  ...shortFields,
  accepted: acceptedList,
  level,
  steps: storedSteps,
});

/**
 * What the editor form holds: the same fields with the steps as rows (`{ textMd }`, so each row
 * is a field of its own). It parses to an EditInput by the same rules (a step's own length is
 * checked on the row, before blank rows are dropped, so its path is the row's `steps.1.textMd`).
 * The form and the Server Action both parse with it.
 */
export const editFormSchema = z.object({
  ...fields,
  level: formLevel.optional(),
  steps: formSteps,
});
// The other accepted forms are typed in one field, separated by semicolons ("0,5; 50%").
export const shortAnswerEditFormSchema = z.object({
  ...shortFields,
  accepted: z.string().transform(splitAccepted).pipe(acceptedList),
  level: formLevel.optional(),
  steps: formSteps,
});

const isShortAnswer = (raw: unknown) =>
  (raw as { type?: unknown } | null)?.type === "short_answer";

/** The form schema for what the editor sent: by the type it names, else multiple choice. */
export const editFormSchemaFor = (raw: unknown) =>
  isShortAnswer(raw) ? shortAnswerEditFormSchema : editFormSchema;

/**
 * The values of the editor form (what it holds before it is parsed). One shape for every type:
 * a multiple-choice question has options and a key, an isian singkat names its type and has the
 * accepted forms and the unit.
 */
export interface EditFormValues extends Omit<z.input<typeof editFormSchema>, "options"> {
  type?: "short_answer";
  options: { label: OptionLabel; textMd: string }[];
  accepted?: string;
  unit?: string;
}

export type ParsedEditInput =
  { ok: true; value: EditInput } | { ok: false; fields: string[] };

/** Field paths of what is wrong, e.g. "stemMd" or "options.2.textMd"; empty when not an object. */
export function parseEditInput(raw: unknown): ParsedEditInput {
  const parsed = (
    isShortAnswer(raw) ? shortAnswerEditInputSchema : editInputSchema
  ).safeParse(raw);
  if (parsed.success) return { ok: true, value: parsed.data };
  const fields = new Set<string>();
  for (const issue of parsed.error.issues) {
    if (issue.path.length > 0) fields.add(issue.path.join("."));
  }
  return { ok: false, fields: [...fields] };
}
