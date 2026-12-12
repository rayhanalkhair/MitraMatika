// Uraian (D-010): a model answer, key points and steps, with one score per question.
import { z } from "zod";
import { ENABLED_QUESTION_TYPES, ESSAY_LIMITS } from "@/lib/question-types";
import { essayQuestionSchema, type EssayQuestion } from "./essay-schema";
import { LENGTH_LIMITS, type StructuralFinding } from "./mc-checks";
import { isEvaluable } from "./short-answer-value";
import type { QuestionTypeDef, StoredVersion } from "./types";

/** An uraian version as stored. A field the stored row does not hold readably is null. */
export interface EssayBody {
  type: "essay";
  stemMd: string;
  /** The model answer. */
  answerDisplayMd: string | null;
  /** The final result the model answer ends in. */
  answerMachine: string | null;
  unit: string | null;
  keyPoints: string[] | null;
  explanationMd: string;
  steps: string[] | null;
}

export type ReviewableEssayBody = EssayBody & {
  answerDisplayMd: string;
  keyPoints: string[];
  steps: string[];
};

export function isReviewableEssayBody(body: EssayBody): body is ReviewableEssayBody {
  return body.answerDisplayMd !== null && body.keyPoints !== null && body.steps !== null;
}

const answerSchema = z
  .object({
    display_md: z.string().nullable().catch(null),
    machine: z.string().nullable().catch(null),
  })
  .catch({ display_md: null, machine: null });
const partsSchema = z
  .object({
    key_points: z.array(z.string()).nullable().catch(null),
    unit: z.string().nullable().catch(null),
  })
  .catch({ key_points: null, unit: null });
const stepsSchema = z.array(z.string());

function fromVersion(row: StoredVersion): EssayBody {
  const answer = answerSchema.parse(row.answer);
  const parts = partsSchema.parse(row.parts);
  const steps = stepsSchema.safeParse(row.steps);
  return {
    type: "essay",
    stemMd: row.stemMd,
    answerDisplayMd: answer.display_md,
    answerMachine: answer.machine,
    unit: parts.unit,
    keyPoints: parts.key_points,
    explanationMd: row.explanationMd,
    steps: steps.success ? steps.data : null,
  };
}

const finding = (
  code: StructuralFinding["code"],
  message: string,
): StructuralFinding => ({ code, message });
const tooLong = (message: string) => finding("length_out_of_bounds", message);

// What any content must pass, a teacher's edit included.
function contentChecks(question: EssayQuestion): StructuralFinding[] {
  const findings: StructuralFinding[] = [];
  const points = question.key_points;
  const { minKeyPoints, maxKeyPoints } = ESSAY_LIMITS;

  if (points.length < minKeyPoints || points.length > maxKeyPoints) {
    findings.push(
      finding(
        "key_point_count",
        `Poin penilaian harus ${String(minKeyPoints)} sampai ${String(maxKeyPoints)} buah.`,
      ),
    );
  }
  if (points.some((point) => point.length > ESSAY_LIMITS.keyPoint)) {
    findings.push(
      tooLong(
        `Ada poin penilaian yang melebihi ${String(ESSAY_LIMITS.keyPoint)} karakter.`,
      ),
    );
  }
  if (question.stem_md.length > LENGTH_LIMITS.stem) {
    findings.push(tooLong(`Teks soal melebihi ${String(LENGTH_LIMITS.stem)} karakter.`));
  }
  if (question.answer.display_md.length > ESSAY_LIMITS.answer) {
    findings.push(
      tooLong(`Jawaban model melebihi ${String(ESSAY_LIMITS.answer)} karakter.`),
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

// The rules for a freshly generated question: also that the machine can work out the final result,
// and that the working is shown.
function structuralChecks(question: EssayQuestion): StructuralFinding[] {
  const findings = contentChecks(question);
  if (!isEvaluable(question.answer.machine)) {
    findings.push(
      finding(
        "answer_not_evaluable",
        "Hasil akhir bukan bilangan atau ekspresi yang bisa dihitung.",
      ),
    );
  }
  if (question.steps.length < 2) {
    findings.push(
      finding("steps_missing", "Soal uraian memerlukan minimal 2 langkah penyelesaian."),
    );
  }
  return findings;
}

export const essayType: QuestionTypeDef<
  "essay",
  EssayQuestion,
  EssayBody,
  StructuralFinding
> = {
  id: "essay",
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("essay"),
  aiSchema: essayQuestionSchema,
  toVersion: (ai) => ({
    stemMd: ai.stem_md,
    options: [],
    answer: { display_md: ai.answer.display_md, machine: ai.answer.machine },
    explanationMd: ai.explanation_md,
    steps: ai.steps,
    parts: { key_points: ai.key_points, unit: ai.answer.unit ?? null },
    verificationClaims: ai.verification_claims,
  }),
  fromVersion,
  structuralChecks,
  contentChecks,
  claimKinds: ["numeric_eval", "expression_equivalent", "equation_solution"],
  // The machine can check the final result only, never what the teacher looks for.
  uncheckedPart: "Poin penilaian tidak diperiksa mesin. Periksa sendiri.",
  // No options to order.
  arrangeOptions: (ai) => ai,
  // One score (D-010).
  keyParts: (body, points) => [{ answerMd: body.answerDisplayMd ?? "", points }],
  searchText: (version) => {
    const answer = answerSchema.parse(version.answer).display_md;
    return [
      version.stemMd,
      ...(answer ? [answer] : []),
      ...(partsSchema.parse(version.parts).key_points ?? []),
      version.explanationMd,
    ];
  },
  // Not measured. A uraian prints about twice the output of a pilihan ganda, so by the same sum
  // as TOKENS_PER_QUESTION (2K prompt, 5 x 1.4K output, 2.5K cross-check) this is about 2.4K.
  tokensPerQuestion: 2_400,
  outputTokensPerQuestion: 1_400,
};
