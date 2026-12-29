// PG kompleks: several statements, each right or wrong. As `multi_select` the right ones are the
// options to choose; as `true_false` and `agree` the student judges every statement.
import { z } from "zod";
import {
  COMPLEX_VARIANTS,
  complexAnswer,
  ENABLED_QUESTION_TYPES,
  statementLabel,
  statementWord,
  type ComplexVariant,
} from "@/lib/question-types";
import { arrangeStatements } from "./arrange-options";
import {
  complexChoiceQuestionSchema,
  type ComplexChoiceQuestion,
} from "./complex-choice-schema";
import { LENGTH_LIMITS, sameValue, type StructuralFinding } from "./mc-checks";
import { checkAbout } from "./statement-check";
import type { QuestionTypeDef, StoredVersion } from "./types";

export const COMPLEX_LIMITS = {
  statement: LENGTH_LIMITS.option,
  max: 5,
  // A multi_select has 4 or 5 options, a statement list 3 to 5.
  minOptions: 4,
  minStatements: 3,
  minCorrect: 2,
} as const;

export interface ComplexBodyStatement {
  textMd: string;
  correct: boolean;
  /** On a wrong statement: the typical mistake behind it. */
  mistakeMd?: string;
}

/** A PG kompleks version as stored. A field the stored row does not hold readably is null. */
export interface ComplexChoiceBody {
  type: "complex_choice";
  stemMd: string;
  variant: ComplexVariant | null;
  statements: ComplexBodyStatement[] | null;
  answerDisplayMd: string | null;
  answerMachine: string | null;
  explanationMd: string;
  steps: string[] | null;
}

export type ReviewableComplexChoiceBody = ComplexChoiceBody & {
  variant: ComplexVariant;
  statements: ComplexBodyStatement[];
  answerDisplayMd: string;
  steps: string[];
};

export function isReviewableComplexChoiceBody(
  body: ComplexChoiceBody,
): body is ReviewableComplexChoiceBody {
  const count = body.statements?.length ?? 0;
  return (
    body.variant !== null &&
    count >= COMPLEX_LIMITS.minStatements &&
    count <= COMPLEX_LIMITS.max &&
    body.answerDisplayMd !== null &&
    body.steps !== null
  );
}

const answerSchema = z
  .object({
    display_md: z.string().nullable().catch(null),
    machine: z.string().nullable().catch(null),
  })
  .catch({ display_md: null, machine: null });
const statementsSchema = z.array(
  z.object({
    text_md: z.string(),
    correct: z.boolean(),
    mistake_md: z.string().optional().catch(undefined),
  }),
);
const partsSchema = z
  .object({
    variant: z.enum(COMPLEX_VARIANTS).nullable().catch(null),
    statements: statementsSchema.nullable().catch(null),
  })
  .catch({ variant: null, statements: null });
const stepsSchema = z.array(z.string());

function fromVersion(row: StoredVersion): ComplexChoiceBody {
  const answer = answerSchema.parse(row.answer);
  const parts = partsSchema.parse(row.parts);
  const steps = stepsSchema.safeParse(row.steps);
  return {
    type: "complex_choice",
    stemMd: row.stemMd,
    variant: parts.variant,
    statements:
      parts.statements?.map((s) => ({
        textMd: s.text_md,
        correct: s.correct,
        ...(s.mistake_md ? { mistakeMd: s.mistake_md } : {}),
      })) ?? null,
    answerDisplayMd: answer.display_md,
    answerMachine: answer.machine,
    explanationMd: row.explanationMd,
    steps: steps.success ? steps.data : null,
  };
}

const variantOf = (question: ComplexChoiceQuestion): ComplexVariant =>
  question.variant ?? "true_false";

const finding = (
  code: StructuralFinding["code"],
  message: string,
): StructuralFinding => ({ code, message });

// What any content must pass, a teacher's edit included.
function contentChecks(question: ComplexChoiceQuestion): StructuralFinding[] {
  const findings: StructuralFinding[] = [];
  const variant = variantOf(question);
  const { statements } = question;
  const multi = variant === "multi_select";
  const min = multi ? COMPLEX_LIMITS.minOptions : COMPLEX_LIMITS.minStatements;

  if (statements.length < min || statements.length > COMPLEX_LIMITS.max) {
    findings.push(
      finding(
        "statement_count",
        `${multi ? "Pilihan" : "Pernyataan"} harus ${String(min)} sampai ${String(COMPLEX_LIMITS.max)} buah.`,
      ),
    );
  }
  if (multi && statements.filter((s) => s.correct).length < COMPLEX_LIMITS.minCorrect) {
    findings.push(
      finding(
        "correct_count",
        `Pilihan benar harus minimal ${String(COMPLEX_LIMITS.minCorrect)}.`,
      ),
    );
  }

  const collisions: string[] = [];
  for (let i = 0; i < statements.length; i += 1) {
    for (let j = i + 1; j < statements.length; j += 1) {
      if (sameValue(statements[i].text_md, statements[j].text_md)) {
        collisions.push(
          `${statementLabel(variant, i)} dan ${statementLabel(variant, j)}`,
        );
      }
    }
  }
  if (collisions.length > 0) {
    findings.push(
      finding(
        "options_not_distinct",
        `${multi ? "Pilihan" : "Pernyataan"} bernilai sama: ${collisions.join("; ")}.`,
      ),
    );
  }

  const tooLong = (message: string) => finding("length_out_of_bounds", message);
  if (question.stem_md.length > LENGTH_LIMITS.stem) {
    findings.push(tooLong(`Teks soal melebihi ${String(LENGTH_LIMITS.stem)} karakter.`));
  }
  if (statements.some((s) => s.text_md.length > COMPLEX_LIMITS.statement)) {
    findings.push(
      tooLong(
        `Ada pernyataan yang melebihi ${String(COMPLEX_LIMITS.statement)} karakter.`,
      ),
    );
  }
  if (question.explanation_md.length > LENGTH_LIMITS.explanation) {
    findings.push(
      tooLong(`Pembahasan melebihi ${String(LENGTH_LIMITS.explanation)} karakter.`),
    );
  }
  if (
    question.steps.length > LENGTH_LIMITS.maxSteps ||
    question.steps.some((step) => step.length > LENGTH_LIMITS.step)
  ) {
    findings.push(
      tooLong(
        `Langkah penyelesaian melebihi batas (${String(LENGTH_LIMITS.maxSteps)} langkah, ${String(LENGTH_LIMITS.step)} karakter per langkah).`,
      ),
    );
  }
  return findings;
}

// The rules for a freshly generated question (D-052): also that every wrong statement says which
// mistake it comes from, and that a multi_select leaves something out.
function structuralChecks(question: ComplexChoiceQuestion): StructuralFinding[] {
  const findings = contentChecks(question);
  const variant = variantOf(question);
  const wrong = question.statements
    .map((s, i) => ({ ...s, label: statementLabel(variant, i) }))
    .filter((s) => !s.correct);
  const missing = wrong.filter((s) => !s.mistake_md);
  if (missing.length > 0) {
    findings.push(
      finding(
        "mistake_note_missing",
        `Pernyataan salah tanpa catatan kesalahan: ${missing.map((s) => s.label).join(", ")}.`,
      ),
    );
  }
  if (wrong.some((s) => (s.mistake_md?.length ?? 0) > LENGTH_LIMITS.option)) {
    findings.push(
      finding(
        "length_out_of_bounds",
        `Ada catatan kesalahan yang melebihi ${String(LENGTH_LIMITS.option)} karakter.`,
      ),
    );
  }
  if (variant === "multi_select" && wrong.length === 0) {
    findings.push(finding("correct_count", "Harus ada minimal satu pilihan yang salah."));
  }
  return findings;
}

function statementTexts(parts: unknown): string[] {
  return partsSchema.parse(parts).statements?.map((s) => s.text_md) ?? [];
}

export const complexChoiceType: QuestionTypeDef<
  "complex_choice",
  ComplexChoiceQuestion,
  ComplexChoiceBody,
  StructuralFinding
> = {
  id: "complex_choice",
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("complex_choice"),
  aiSchema: complexChoiceQuestionSchema,
  toVersion: (ai) => {
    const variant = variantOf(ai);
    return {
      stemMd: ai.stem_md,
      options: [],
      // Worked out from the statements, so the key has one source.
      answer: complexAnswer(
        variant,
        ai.statements.map((s) => s.correct),
      ),
      explanationMd: ai.explanation_md,
      steps: ai.steps,
      parts: {
        variant,
        statements: ai.statements.map((s) => ({
          text_md: s.text_md,
          correct: s.correct,
          // A note on a right statement would call it a mistake.
          ...(s.mistake_md && !s.correct ? { mistake_md: s.mistake_md } : {}),
        })),
      },
      // One claim for every statement; without a computation it stays unchecked.
      verificationClaims: ai.statements.map((s, index) => ({
        type: "statement_truth" as const,
        index,
        truth: s.correct,
        ...checkAbout(s.text_md, s.check),
      })),
    };
  },
  fromVersion,
  structuralChecks,
  contentChecks,
  claimKinds: ["statement_truth"],
  arrangeOptions: arrangeStatements,
  // Partial credit (D-053): an equal share for every statement.
  keyParts: (body, points) => {
    const statements = body.statements ?? [];
    const variant = body.variant ?? "true_false";
    return statements.map((s, i) => ({
      answerMd: `(${statementLabel(variant, i)}) ${statementWord(variant, s.correct)}`,
      points: points / statements.length,
    }));
  },
  searchText: (version) => [
    version.stemMd,
    ...statementTexts(version.parts),
    version.explanationMd,
  ],
  // Not measured yet: the same estimate as multiple choice until the owner eval.
  tokensPerQuestion: 1_600,
  outputTokensPerQuestion: 900,
};
