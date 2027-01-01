// Turning a form into a question of its type, and checking it: the one set of rules for a new
// question and for an edit of one.
import type { FigureSpec } from "@/features/figures/spec";
import { claimSchema, decidingClaims, type Claim } from "@/features/generation";
import {
  complexAnswer,
  figureFindings,
  isReviewableComplexChoiceBody,
  isReviewableEssayBody,
  isReviewableMatchingBody,
  isReviewableMcBody,
  isReviewableShortAnswerBody,
  isReviewableTwoTierBody,
  keyWithinRules,
  machineValueOf,
  matchingAnswer,
  piContext,
  responseLabel,
  typeDef,
  withUncheckedPart,
  type BuiltQuestionType,
  type GeneratedQuestion,
  type MultipleChoiceQuestion,
  type QuestionBody,
  type ReviewableComplexChoiceBody,
  type ReviewableEssayBody,
  type ReviewableMatchingBody,
  type ReviewableMcBody,
  type ReviewableShortAnswerBody,
  type ReviewableTwoTierBody,
  type StructuralFinding,
} from "@/features/question-types";
import {
  CROSS_CHECK_DISAGREES,
  decideStatus,
  verifyClaims,
  type CrossCheckVerdict,
  type QuestionStatus,
} from "@/features/verification";
import { precision, statedPlaces, type AnswerRules } from "@/lib/answer-rules";
import type {
  ComplexChoiceEditInput,
  EditInput,
  EssayEditInput,
  MatchingEditInput,
  McEditInput,
  ShortAnswerEditInput,
  TwoTierEditInput,
} from "../schema/edit-input";
const keyText = (options: { label: string; textMd: string }[], key: string) =>
  options.find((option) => option.label === key)?.textMd.trim();

export interface DraftedEdit {
  question: GeneratedQuestion;
  // The question's math changed: its claims and the second solve no longer describe it.
  mathChanged: boolean;
  // The answer was retyped as its rounding: the exact value behind it stays.
  restated?: boolean;
  machine: string;
  claims: Claim[];
}

export type Difficulty = "mudah" | "sedang" | "sulit";

/** The version an edit starts from; null when the question is new. */
type Before<Body> = {
  stored: Body;
  stemMd: string;
  claims: unknown;
  figureChanged: boolean;
} | null;

const THOUSANDS = /(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?![\d.])/g;

/** The final answer of a choice the teacher wrote is its marked option. */
export function followKey(content: EditInput): EditInput {
  if (content.type !== undefined && content.type !== "two_tier") return content;
  const marked = keyText(content.options, content.correctLabel);
  return marked === undefined ? content : { ...content, answerDisplayMd: marked };
}

const storedClaims = (raw: unknown): Claim[] =>
  (Array.isArray(raw) ? raw : []).flatMap((claim: unknown) => {
    const parsed = claimSchema.safeParse(claim);
    return parsed.success ? [parsed.data] : [];
  });

function draftMc(
  content: McEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableMcBody & { answerMachine: string }>,
): DraftedEdit {
  const newKeyText = keyText(content.options, content.correctLabel);
  const changed =
    before === null ||
    before.figureChanged ||
    content.stemMd !== before.stemMd.trim() ||
    content.answerDisplayMd !== before.stored.answerDisplayMd.trim() ||
    newKeyText !== keyText(before.stored.options, before.stored.correctLabel);
  const kept = changed ? null : before;

  // The machine answer is never typed: it stays while the math stays, else it follows the key,
  // without the thousands dots a machine would read as a decimal point.
  const machine = kept
    ? kept.stored.answerMachine
    : (newKeyText ?? "").replace(THOUSANDS, (number) => number.replace(/\./g, ""));
  const keyIndex = content.options.findIndex(
    (option) => option.label === content.correctLabel,
  );
  const claims = storedClaims(kept?.claims).map((claim) =>
    claim.type === "choice_matches_answer"
      ? {
          ...claim,
          options: content.options.map((option) => option.textMd),
          markedIndex: keyIndex,
          answer: machine,
        }
      : claim,
  );
  return {
    mathChanged: changed,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      // A note describes the value it was written for, so it follows that text; a rewritten
      // option has none, and the key never does (toVersion drops it).
      options: content.options.map((o) => {
        const note = before?.stored.options.find(
          (old) => old.textMd.trim() === o.textMd,
        )?.mistakeMd;
        return {
          label: o.label,
          text_md: o.textMd,
          ...(note ? { mistake_md: note } : {}),
        };
      }),
      correctLabel: content.correctLabel,
      answer: { display_md: content.answerDisplayMd, machine },
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

function draftShortAnswer(
  content: ShortAnswerEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableShortAnswerBody & { answerMachine: string }>,
  rules?: AnswerRules | null,
): DraftedEdit {
  // The unit is part of the answer: "12 cm" and "12 m" are different questions' answers.
  const sameQuestion =
    before?.figureChanged === false &&
    content.stemMd === before.stemMd.trim() &&
    content.unit === (before.stored.unit ?? "").trim();
  const sameText = content.answerDisplayMd === before?.stored.answerDisplayMd.trim();
  // Only of an unchanged question can another text be the same answer, rounded.
  const restated =
    sameQuestion &&
    !sameText &&
    rules?.exactness.kind === "round" &&
    keyWithinRules(content.answerDisplayMd, before.stored.answerMachine, rules, {
      b: "machine",
      unit: content.unit,
    }) === "equal";
  const mathChanged = !(sameQuestion && (sameText || restated));
  // The machine answer is never typed: it stays while the answer does, so a fix to the stem or
  // the unit cannot replace a value such as 10*pi with its rounded writing.
  const machine =
    before !== null && (sameText || restated)
      ? before.stored.answerMachine
      : machineValueOf(content.answerDisplayMd, content.unit);
  const claims = storedClaims(mathChanged ? [] : before.claims).filter(
    (claim) => claim.type !== "choice_matches_answer",
  );
  return {
    mathChanged,
    restated,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      hitungan: before?.stored.hitungan ?? false,
      answer: {
        display_md: content.answerDisplayMd,
        machine,
        unit: content.unit === "" ? undefined : content.unit,
      },
      accepted: content.accepted,
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

function draftComplexChoice(
  content: ComplexChoiceEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableComplexChoiceBody>,
): DraftedEdit {
  const variant = before?.stored.variant ?? content.variant;
  const mathChanged =
    before === null ||
    before.figureChanged ||
    content.stemMd !== before.stemMd.trim() ||
    content.statements.length !== before.stored.statements.length ||
    content.statements.some((s, i) => {
      const old = before.stored.statements[i];
      return s.textMd !== old.textMd.trim() || s.correct !== old.correct;
    });
  const claims = storedClaims(mathChanged ? [] : before.claims).filter(
    (claim) => claim.type === "statement_truth",
  );
  const statements = content.statements.map((s, index) => {
    // A note describes the statement it was written for, so it follows that text.
    const note = before?.stored.statements.find(
      (old) => old.textMd.trim() === s.textMd,
    )?.mistakeMd;
    const claim = claims.find((candidate) => candidate.index === index);
    const check =
      claim?.expression !== undefined && claim.value !== undefined
        ? {
            expression: claim.expression,
            value: claim.value,
            ...(claim.relation ? { relation: claim.relation } : {}),
            ...(claim.variables ? { variables: claim.variables } : {}),
          }
        : undefined;
    return {
      text_md: s.textMd,
      correct: s.correct,
      ...(note ? { mistake_md: note } : {}),
      check,
    };
  });
  return {
    mathChanged,
    machine: complexAnswer(
      variant,
      content.statements.map((s) => s.correct),
    ).machine,
    claims,
    question: {
      stem_md: content.stemMd,
      variant,
      statements,
      explanation_md: content.explanationMd,
      steps: content.steps,
      metadata: { difficulty },
    },
  };
}

function draftMatching(
  content: MatchingEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableMatchingBody>,
): DraftedEdit {
  const mathChanged =
    before === null ||
    before.figureChanged ||
    content.stemMd !== before.stemMd.trim() ||
    content.premises.length !== before.stored.premises.length ||
    content.premises.some((premise, i) => {
      const old = before.stored.premises[i];
      return premise.textMd !== old.textMd.trim() || premise.response !== old.response;
    }) ||
    content.responses.length !== before.stored.responses.length ||
    content.responses.some((r, i) => r.textMd !== before.stored.responses[i].trim());
  const claims = storedClaims(mathChanged ? [] : before.claims).filter(
    (claim) => claim.type === "statement_truth",
  );
  const letters = content.responses.map((_, i) => responseLabel(i));
  return {
    mathChanged,
    machine: matchingAnswer(content.premises.map((p) => p.response)).machine,
    claims,
    question: {
      stem_md: content.stemMd,
      premises: content.premises.map((premise, index) => {
        const claim = claims.find((candidate) => candidate.index === index);
        return {
          text_md: premise.textMd,
          response: letters.indexOf(premise.response),
          check:
            claim?.expression !== undefined && claim.value !== undefined
              ? {
                  expression: claim.expression,
                  value: claim.value,
                  ...(claim.variables ? { variables: claim.variables } : {}),
                }
              : undefined,
        };
      }),
      responses: content.responses.map((r) => r.textMd),
      explanation_md: content.explanationMd,
      steps: content.steps,
      metadata: { difficulty },
    },
  };
}

function draftEssay(
  content: EssayEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableEssayBody & { answerMachine: string }>,
): DraftedEdit {
  const mathChanged =
    before === null ||
    before.figureChanged ||
    content.stemMd !== before.stemMd.trim() ||
    content.answerDisplayMd !== before.stored.answerDisplayMd.trim() ||
    (content.unit !== undefined && content.unit !== (before.stored.unit ?? "").trim());
  const unit =
    content.unit === undefined
      ? (before?.stored.unit ?? undefined)
      : content.unit || undefined;
  // The final result is never typed; its claims describe it only while the math stays.
  const machine =
    before?.stored.answerMachine ?? machineValueOf(content.answerDisplayMd, unit);
  const claims = storedClaims(mathChanged ? [] : before.claims);
  return {
    mathChanged,
    machine,
    claims,
    question: {
      stem_md: content.stemMd,
      answer: {
        display_md: content.answerDisplayMd,
        machine,
        unit,
      },
      key_points: content.keyPoints,
      explanation_md: content.explanationMd,
      steps: content.steps,
      verification_claims: claims,
      metadata: { difficulty },
    },
  };
}

// The answer tier is edited like a pilihan ganda; the reasons sit beside it.
function draftTwoTier(
  content: TwoTierEditInput,
  difficulty: Difficulty,
  before: Before<ReviewableTwoTierBody & { answerMachine: string }>,
): DraftedEdit {
  const answer = draftMc(
    { ...content, type: undefined },
    difficulty,
    before && {
      ...before,
      stored: { ...before.stored, type: "multiple_choice" },
    },
  );
  const reasonKeyChanged =
    before !== null &&
    keyText(content.reasonOptions, content.reasonLabel) !==
      keyText(before.stored.reason.options, before.stored.reason.correctLabel);
  return {
    ...answer,
    // The second solve judged the old reason.
    mathChanged: answer.mathChanged || reasonKeyChanged,
    question: {
      ...(answer.question as MultipleChoiceQuestion),
      reason: {
        correctLabel: content.reasonLabel,
        options: content.reasonOptions.map((o) => {
          const note = before?.stored.reason.options.find(
            (old) => old.textMd.trim() === o.textMd,
          )?.mistakeMd;
          return {
            label: o.label,
            text_md: o.textMd,
            ...(note ? { mistake_md: note } : {}),
          };
        }),
      },
    },
  };
}

/** The content as a question of its own type, for a question that has no version yet. */
export function draftNew(content: EditInput, difficulty: Difficulty): DraftedEdit {
  switch (content.type) {
    case "matching":
      return draftMatching(content, difficulty, null);
    case "two_tier":
      return draftTwoTier(content, difficulty, null);
    case "essay":
      return draftEssay(content, difficulty, null);
    case "complex_choice":
      return draftComplexChoice(content, difficulty, null);
    case "short_answer":
      return draftShortAnswer(content, difficulty, null);
    case undefined:
      return draftMc(content, difficulty, null);
  }
}

/** The edit as a question of the stored type; null when the content is not of that type. */
export function draftEdit(
  stored: QuestionBody,
  current: { stemMd: string; verificationClaims: unknown },
  content: EditInput,
  difficulty: Difficulty,
  figureChanged: boolean,
  rules?: AnswerRules | null,
): DraftedEdit | null {
  const { answerMachine } = stored;
  if (answerMachine === null) return null;
  const from = <Body>(body: Body) => ({
    stored: body,
    stemMd: current.stemMd,
    claims: current.verificationClaims,
    figureChanged,
  });
  if (stored.type === "matching") {
    return content.type === "matching" && isReviewableMatchingBody(stored)
      ? draftMatching(content, difficulty, from(stored))
      : null;
  }
  if (stored.type === "two_tier") {
    return content.type === "two_tier" && isReviewableTwoTierBody(stored)
      ? draftTwoTier(content, difficulty, from({ ...stored, answerMachine }))
      : null;
  }
  if (stored.type === "essay") {
    return content.type === "essay" && isReviewableEssayBody(stored)
      ? draftEssay(content, difficulty, from({ ...stored, answerMachine }))
      : null;
  }
  if (stored.type === "complex_choice") {
    return content.type === "complex_choice" &&
      content.variant === stored.variant &&
      isReviewableComplexChoiceBody(stored)
      ? draftComplexChoice(content, difficulty, from(stored))
      : null;
  }
  if (stored.type === "short_answer") {
    return content.type === "short_answer" && isReviewableShortAnswerBody(stored)
      ? draftShortAnswer(content, difficulty, from({ ...stored, answerMachine }), rules)
      : null;
  }
  return content.type === undefined && isReviewableMcBody(stored)
    ? draftMc(content, difficulty, from({ ...stored, answerMachine }))
    : null;
}

// The paper prints the question, the key prints the rule: both must ask for the same rounding.
function ruleFindings(
  stemMd: string,
  { rules, stimulusMd }: { rules?: AnswerRules | null; stimulusMd?: string },
): StructuralFinding[] {
  const stated = statedPlaces(stemMd, stimulusMd);
  if (stated === null || rules?.exactness.kind !== "round") return [];
  const { places } = rules.exactness;
  return places === stated
    ? []
    : [
        {
          code: "rule_not_as_asked",
          message: `Soal meminta pembulatan ${precision(stated)}, tetapi aturan jawabannya ${precision(places)}.`,
        },
      ];
}

export function checkDraft(
  type: BuiltQuestionType,
  draft: DraftedEdit,
  input: {
    figure: FigureSpec | null;
    // A question of a set may state the value of pi in its stimulus.
    stimulusMd?: string;
    crossVerdict: CrossCheckVerdict;
    rules?: AnswerRules | null;
  },
) {
  const { question, claims, machine } = draft;
  // The figure is checked again whatever changed: the text around it may have.
  const findings = [
    ...typeDef(type).contentChecks(question, { rules: input.rules }),
    ...ruleFindings(question.stem_md, input),
    ...(input.figure
      ? figureFindings({ ...question, figure: { spec: input.figure } })
      : []),
  ].filter(
    (finding, i, all) => all.findIndex((f) => f.message === finding.message) === i,
  );
  const pi = piContext(question, input.stimulusMd);
  const verdict = verifyClaims(claims, pi);
  const open = withUncheckedPart(
    type,
    findings.length > 0
      ? "ketidaksesuaian"
      : decideStatus(
          decidingClaims(type, verdict.results, machine),
          input.crossVerdict,
          pi !== undefined,
        ).status,
  );
  const status: QuestionStatus = open.status;
  const checks = [
    ...verdict.results.map((result) => ({
      type: result.claim.type,
      status: result.status,
      detail: result.detail,
    })),
    ...findings.map((finding) => ({
      type: finding.code,
      status: "fail",
      detail: finding.message,
    })),
    ...open.checks,
  ];
  // What contradicts the question, in words.
  const contradictions = checks
    .filter((check) => check.status === "fail")
    .map((check) => check.detail);
  if (status === "ketidaksesuaian" && contradictions.length === 0) {
    contradictions.push(CROSS_CHECK_DISAGREES);
  }
  return { status, checks, contradictions };
}

// Stored beside the content, but neither shown to the solver nor compared with its answer.
const UNJUDGED = new Set(["mistake_md", "key_points", "hitungan"]);

/** The same text for the same values, however the database ordered the keys of a JSON column. */
export const canonicalJson = (value: unknown, skip = new Set<string>()): string =>
  JSON.stringify(value, (key, entry: unknown) => {
    if (skip.has(key)) return undefined;
    return entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(
          Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
        )
      : entry;
  });

/** What the independent solver of a version is shown, and what its answer is compared with. */
export const solverFacts = (version: {
  stemMd: string;
  options: unknown;
  answer: unknown;
  parts?: unknown;
}): string => {
  const { stemMd, options, answer, parts } = version;
  return canonicalJson({ stemMd, options, answer, parts }, UNJUDGED);
};
