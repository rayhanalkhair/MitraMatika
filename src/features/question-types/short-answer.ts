// Isian singkat: no options, one value as the answer. With `hitungan` the student shows the working.
import { z } from "zod";
import { precision, type AnswerRules } from "@/lib/answer-rules";
import { ENABLED_QUESTION_TYPES } from "@/lib/question-types";
import { LENGTH_LIMITS, type StructuralFinding } from "./mc-checks";
import {
  shortAnswerQuestionSchema,
  type ShortAnswerQuestion,
} from "./short-answer-schema";
import {
  compareValues,
  isEvaluable,
  isRounding,
  keyWithinRules,
  withinRules,
} from "./short-answer-value";
import type { QuestionTypeDef, StoredVersion } from "./types";

export const SHORT_ANSWER_LIMITS = {
  answer: LENGTH_LIMITS.option,
  accepted: 100,
  maxAccepted: 6,
  unit: 40,
} as const;

/** A short-answer version as stored. A field the stored row does not hold readably is null. */
export interface ShortAnswerBody {
  type: "short_answer";
  stemMd: string;
  hitungan: boolean;
  answerDisplayMd: string | null;
  answerMachine: string | null;
  unit: string | null;
  accepted: string[];
  explanationMd: string;
  steps: string[] | null;
}

export type ReviewableShortAnswerBody = ShortAnswerBody & {
  answerDisplayMd: string;
  steps: string[];
};

export function isReviewableShortAnswerBody(
  body: ShortAnswerBody,
): body is ReviewableShortAnswerBody {
  return body.answerDisplayMd !== null && body.steps !== null;
}

const answerSchema = z
  .object({
    display_md: z.string().nullable().catch(null),
    machine: z.string().nullable().catch(null),
  })
  .catch({ display_md: null, machine: null });
const partsSchema = z
  .object({
    hitungan: z.boolean().catch(false),
    accepted: z.array(z.string()).catch([]),
    unit: z.string().nullable().catch(null),
  })
  .catch({ hitungan: false, accepted: [], unit: null });
const stepsSchema = z.array(z.string());

function fromVersion(row: StoredVersion): ShortAnswerBody {
  const answer = answerSchema.parse(row.answer);
  const parts = partsSchema.parse(row.parts);
  const steps = stepsSchema.safeParse(row.steps);
  return {
    type: "short_answer",
    stemMd: row.stemMd,
    hitungan: parts.hitungan,
    answerDisplayMd: answer.display_md,
    answerMachine: answer.machine,
    unit: parts.unit,
    accepted: parts.accepted,
    explanationMd: row.explanationMd,
    steps: steps.success ? steps.data : null,
  };
}

const outOfBounds = (message: string): StructuralFinding => ({
  code: "length_out_of_bounds",
  message,
});

// "7.3333" as the teacher reads it; a long value is left out.
const shownValue = (machine: string) =>
  machine.length > 30
    ? ""
    : ` Nilai tepatnya ${/^-?\d+\.\d+$/.test(machine) ? machine.replace(".", ",") : machine}.`;

// What any content must pass: only what is proven wrong. `edited`: a teacher looked at the key.
function checksOf(
  question: ShortAnswerQuestion,
  rules: AnswerRules | null | undefined,
  edited: boolean,
): StructuralFinding[] {
  const findings: StructuralFinding[] = [];
  const { display_md: display, machine, unit } = question.answer;

  const against = { b: "machine", unit } as const;

  // Only under rounding can a value be right and still be written wrong.
  const rounding =
    rules?.exactness.kind === "round" ? precision(rules.exactness.places) : "";
  const rightValue = (form: string) =>
    rounding !== "" && compareValues(form, machine, against) !== "different";

  const exactWanted = rules?.exactness.kind === "exact";
  // A rounded key is wrong only where a rule asks for something else.
  const isRounded = edited && rounding === "" && isRounding(display, machine, against);
  if (
    keyWithinRules(display, machine, rules, against) === "different" &&
    !(isRounded && !exactWanted)
  ) {
    findings.push({
      code: "key_not_final_answer",
      message: rightValue(display)
        ? `Kunci jawaban tidak dibulatkan sesuai aturan jawaban (${rounding}).`
        : isRounded
          ? `Kunci jawaban adalah pembulatan.${shownValue(machine)}`
          : "Jawaban yang ditampilkan tidak sama dengan jawaban akhir.",
    });
  }
  const refused = question.accepted.filter(
    (form) => withinRules(form, machine, rules, against) === "different",
  );
  const unequal = refused.filter((form) => !rightValue(form));
  if (unequal.length > 0) {
    findings.push({
      code: "accepted_not_equal",
      message: `Bentuk jawaban lain tidak sama nilainya: ${unequal.join("; ")}.`,
    });
  }
  const unrounded = refused.filter(rightValue);
  if (unrounded.length > 0) {
    findings.push({
      code: "accepted_not_equal",
      message: `Bentuk jawaban lain tidak sesuai aturan jawaban: ${unrounded.join("; ")}.`,
    });
  }

  if (question.stem_md.length > LENGTH_LIMITS.stem) {
    findings.push(
      outOfBounds(`Teks soal melebihi ${String(LENGTH_LIMITS.stem)} karakter.`),
    );
  }
  if (
    display.length > SHORT_ANSWER_LIMITS.answer ||
    (unit?.length ?? 0) > SHORT_ANSWER_LIMITS.unit ||
    question.accepted.some((form) => form.length > SHORT_ANSWER_LIMITS.accepted)
  ) {
    findings.push(outOfBounds("Jawaban melebihi batas panjang."));
  }
  if (question.explanation_md.length > LENGTH_LIMITS.explanation) {
    findings.push(
      outOfBounds(`Pembahasan melebihi ${String(LENGTH_LIMITS.explanation)} karakter.`),
    );
  }
  if (
    question.steps.length > LENGTH_LIMITS.maxSteps ||
    question.steps.some((step) => step.length > LENGTH_LIMITS.step)
  ) {
    findings.push(
      outOfBounds(
        `Langkah penyelesaian melebihi batas (${String(LENGTH_LIMITS.maxSteps)} langkah, ${String(LENGTH_LIMITS.step)} karakter per langkah).`,
      ),
    );
  }
  return findings;
}

// The rules for a freshly generated question: also that the machine can work out the answer.
// An accepted form it cannot read was already dropped by the batch parser.
function structuralChecks(
  question: ShortAnswerQuestion,
  { rules }: { rules?: AnswerRules | null } = {},
): StructuralFinding[] {
  const findings = checksOf(question, rules, false);
  const { machine } = question.answer;
  if (!isEvaluable(machine)) {
    findings.push({
      code: "answer_not_evaluable",
      message: "Jawaban akhir bukan bilangan atau ekspresi yang bisa dihitung.",
    });
  }
  if (question.hitungan === true && question.steps.length < 2) {
    findings.push({
      code: "steps_missing",
      message: "Soal hitungan memerlukan minimal 2 langkah penyelesaian.",
    });
  }
  return findings;
}

export const shortAnswerType: QuestionTypeDef<
  "short_answer",
  ShortAnswerQuestion,
  ShortAnswerBody,
  StructuralFinding
> = {
  id: "short_answer",
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("short_answer"),
  aiSchema: shortAnswerQuestionSchema,
  toVersion: (ai) => ({
    stemMd: ai.stem_md,
    options: [],
    answer: { display_md: ai.answer.display_md, machine: ai.answer.machine },
    explanationMd: ai.explanation_md,
    steps: ai.steps,
    parts: {
      hitungan: ai.hitungan === true,
      accepted: ai.accepted,
      unit: ai.answer.unit ?? null,
    },
    verificationClaims: ai.verification_claims,
  }),
  fromVersion,
  structuralChecks,
  contentChecks: (question, { rules } = {}) => checksOf(question, rules, true),
  claimKinds: ["numeric_eval", "expression_equivalent", "equation_solution"],
  // No options to order.
  arrangeOptions: (ai) => ai,
  keyParts: (body, points) => [{ answerMd: body.answerDisplayMd ?? "", points }],
  searchText: (version) => {
    const answer = answerSchema.parse(version.answer).display_md;
    return [version.stemMd, ...(answer ? [answer] : []), version.explanationMd];
  },
  // Not measured yet: the same estimate as multiple choice until the owner eval.
  tokensPerQuestion: 1_600,
  outputTokensPerQuestion: 700,
};
