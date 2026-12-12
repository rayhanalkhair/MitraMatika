// Menjodohkan: numbered premises, each matched to one lettered response, with one or two responses
// left over. Every pair is worth an equal share of the points (D-053).
import { z } from "zod";
import {
  ENABLED_QUESTION_TYPES,
  MATCHING_LIMITS,
  matchingAnswer,
  responseLabel,
} from "@/lib/question-types";
import { arrangePairs } from "./arrange-options";
import { matchingQuestionSchema, type MatchingQuestion } from "./matching-schema";
import { LENGTH_LIMITS, sameValue, type StructuralFinding } from "./mc-checks";
import { checkGives } from "./statement-check";
import type { QuestionTypeDef, StoredVersion } from "./types";

export interface MatchingPremise {
  textMd: string;
  /** The letter of its response. */
  response: string;
}

/** A menjodohkan version as stored. A field the stored row does not hold readably is null. */
export interface MatchingBody {
  type: "matching";
  stemMd: string;
  premises: MatchingPremise[] | null;
  /** In letter order, A first. */
  responses: string[] | null;
  answerDisplayMd: string | null;
  answerMachine: string | null;
  explanationMd: string;
  steps: string[] | null;
}

export type ReviewableMatchingBody = MatchingBody & {
  premises: MatchingPremise[];
  responses: string[];
  answerDisplayMd: string;
  steps: string[];
};

export function isReviewableMatchingBody(
  body: MatchingBody,
): body is ReviewableMatchingBody {
  const { premises, responses } = body;
  if (premises === null || responses === null) return false;
  const letters = new Set(responses.map((_, i) => responseLabel(i)));
  return (
    premises.length >= MATCHING_LIMITS.minPremises &&
    premises.length <= MATCHING_LIMITS.maxPremises &&
    responses.length <= MATCHING_LIMITS.maxPremises + MATCHING_LIMITS.maxExtras &&
    premises.every((premise) => letters.has(premise.response)) &&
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
const partsSchema = z
  .object({
    premises: z
      .array(z.object({ text_md: z.string(), response: z.string() }))
      .nullable()
      .catch(null),
    responses: z.array(z.string()).nullable().catch(null),
  })
  .catch({ premises: null, responses: null });
const stepsSchema = z.array(z.string());

function fromVersion(row: StoredVersion): MatchingBody {
  const answer = answerSchema.parse(row.answer);
  const parts = partsSchema.parse(row.parts);
  const steps = stepsSchema.safeParse(row.steps);
  return {
    type: "matching",
    stemMd: row.stemMd,
    premises:
      parts.premises?.map((p) => ({ textMd: p.text_md, response: p.response })) ?? null,
    responses: parts.responses,
    answerDisplayMd: answer.display_md,
    answerMachine: answer.machine,
    explanationMd: row.explanationMd,
    steps: steps.success ? steps.data : null,
  };
}

const finding = (
  code: StructuralFinding["code"],
  message: string,
): StructuralFinding => ({ code, message });

// The labels of the entries that repeat an earlier one's value: "A dan C".
function collisions(texts: string[], label: (index: number) => string): string[] {
  return texts.flatMap((text, i) =>
    texts
      .slice(i + 1)
      .flatMap((other, j) =>
        sameValue(text, other) ? [`${label(i)} dan ${label(i + 1 + j)}`] : [],
      ),
  );
}

// What any content must pass, a teacher's edit included.
function contentChecks(question: MatchingQuestion): StructuralFinding[] {
  const findings: StructuralFinding[] = [];
  const { premises, responses } = question;
  const { minPremises, maxPremises, minExtras, maxExtras } = MATCHING_LIMITS;

  if (premises.length < minPremises || premises.length > maxPremises) {
    findings.push(
      finding(
        "statement_count",
        `Pernyataan harus ${String(minPremises)} sampai ${String(maxPremises)} buah.`,
      ),
    );
  }
  const extras = responses.length - premises.length;
  if (extras < minExtras || extras > maxExtras) {
    findings.push(
      finding(
        "response_count",
        `Pilihan jawaban harus ${String(minExtras)} atau ${String(maxExtras)} lebih banyak daripada pernyataan.`,
      ),
    );
  }

  const picked = premises.map((p) => p.response);
  if (
    new Set(picked).size !== picked.length ||
    picked.some((index) => index < 0 || index >= responses.length)
  ) {
    findings.push(
      finding(
        "pairing_not_one_to_one",
        "Setiap pernyataan harus punya satu pasangan sendiri.",
      ),
    );
  }

  const same = [
    ...collisions(responses, responseLabel),
    ...collisions(
      premises.map((p) => p.text_md),
      (i) => String(i + 1),
    ),
  ];
  if (same.length > 0) {
    findings.push(
      finding("options_not_distinct", `Isian bernilai sama: ${same.join("; ")}.`),
    );
  }

  const tooLong = (message: string) => finding("length_out_of_bounds", message);
  if (question.stem_md.length > LENGTH_LIMITS.stem) {
    findings.push(tooLong(`Teks soal melebihi ${String(LENGTH_LIMITS.stem)} karakter.`));
  }
  const texts = [...premises.map((p) => p.text_md), ...responses];
  if (texts.some((text) => text.length > LENGTH_LIMITS.option)) {
    findings.push(
      tooLong(
        `Ada pernyataan atau pilihan yang melebihi ${String(LENGTH_LIMITS.option)} karakter.`,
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

function searchParts(parts: unknown): string[] {
  const { premises, responses } = partsSchema.parse(parts);
  return [...(premises?.map((p) => p.text_md) ?? []), ...(responses ?? [])];
}

export const matchingType: QuestionTypeDef<
  "matching",
  MatchingQuestion,
  MatchingBody,
  StructuralFinding
> = {
  id: "matching",
  enabled: (ENABLED_QUESTION_TYPES as readonly string[]).includes("matching"),
  // The input is the model's shape, the output ours.
  aiSchema: matchingQuestionSchema,
  toVersion: (ai) => {
    const premises = ai.premises.map((p) => ({
      text_md: p.text_md,
      response: responseLabel(p.response),
    }));
    return {
      stemMd: ai.stem_md,
      options: [],
      // Worked out from the pairs, so the key has one source.
      answer: matchingAnswer(premises.map((p) => p.response)),
      explanationMd: ai.explanation_md,
      steps: ai.steps,
      parts: { premises, responses: ai.responses },
      // One claim for every pair: the computation must give the value of its response.
      verificationClaims: ai.premises.map((p, index) => ({
        type: "statement_truth" as const,
        index,
        truth: true,
        ...checkGives(ai.responses[p.response] ?? "", p.check),
      })),
    };
  },
  fromVersion,
  structuralChecks: contentChecks,
  contentChecks,
  claimKinds: ["statement_truth"],
  arrangeOptions: arrangePairs,
  keyParts: (body, points) => {
    const premises = body.premises ?? [];
    return premises.map((p, i) => ({
      answerMd: `(${String(i + 1)}) ${p.response}`,
      points: points / premises.length,
    }));
  },
  searchText: (version) => [
    version.stemMd,
    ...searchParts(version.parts),
    version.explanationMd,
  ],
  // Not measured. Up to six pairs and two extras are longer than a pilihan ganda, so a batch of
  // four shares the output ceiling until the owner eval.
  tokensPerQuestion: 2_000,
  outputTokensPerQuestion: 1_200,
};
