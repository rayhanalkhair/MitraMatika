// The independent second solve of one stored version, by type, and which of its claims actually
// check its answer.
import type { createGateway, DataClass } from "@/lib/ai";
import {
  asKeyed,
  compareValues,
  piContext,
  OPTION_LABELS,
  readStoredBody,
  statedResults,
  statementWord,
  stimulusText,
  type BuiltQuestionType,
} from "@/features/question-types";
import {
  crossCheckVerdict,
  type ClaimResult,
  type CrossCheckVerdict,
} from "@/features/verification";
import { figureAlt } from "@/features/figures/alt";
import { matchType } from "@/lib/match-type";
import {
  SOLVE_COMPLEX_CHOICE_PROMPT_VERSION,
  SOLVE_ESSAY_PROMPT_VERSION,
  SOLVE_INDEPENDENT_PROMPT_VERSION,
  SOLVE_MATCHING_PROMPT_VERSION,
  SOLVE_SHORT_ANSWER_PROMPT_VERSION,
  SOLVE_TWO_TIER_PROMPT_VERSION,
} from "./prompts/solve-independent.id";
import {
  solveComplexChoice,
  solveIndependent,
  solveMatching,
  solveShortAnswer,
  solveTwoTier,
  type SolveIndependentOptions,
} from "./solve-independent";
import type { CurrentVersion } from "./verify-persist";

type TypeTag = { [K in BuiltQuestionType]: { type: K } }[BuiltQuestionType];

export interface CrossCheckResult {
  provider: string;
  model: string;
  verdict: CrossCheckVerdict;
  // What is stored with the verdict (never shown to the teacher beyond the verdict).
  details: { correctLabel?: string | null; reasonLabel?: string; machine: string };
}

export function crossCheckPromptVersion(type: BuiltQuestionType): string {
  return matchType<TypeTag, string>(
    { type },
    {
      multiple_choice: () => SOLVE_INDEPENDENT_PROMPT_VERSION,
      short_answer: () => SOLVE_SHORT_ANSWER_PROMPT_VERSION,
      complex_choice: () => SOLVE_COMPLEX_CHOICE_PROMPT_VERSION,
      essay: () => SOLVE_ESSAY_PROMPT_VERSION,
      matching: () => SOLVE_MATCHING_PROMPT_VERSION,
      two_tier: () => SOLVE_TWO_TIER_PROMPT_VERSION,
    },
  );
}

const clampText = (text: string, max: number) =>
  text.replace(/\s+/g, " ").trim().slice(0, max);

// The four texts in A to D order.
function labelled(pairs: string[][]): [string, string, string, string] {
  const byLabel = new Map(pairs.map(([label, text]) => [label, text]));
  return OPTION_LABELS.map((label) => byLabel.get(label) ?? "") as [
    string,
    string,
    string,
    string,
  ];
}

const optionTexts = (version: CurrentVersion) =>
  labelled(version.options.map((option) => [option.label, option.text_md]));

// The results the keyed option states, when it states more than one.
const keyedResults = (version: CurrentVersion) =>
  statedResults(
    version.options.find((option) => option.label === version.answer.correctLabel)
      ?.text_md ?? "",
  );

// The stored answer and its accepted forms. Agreement with any of them is agreement; a
// contradiction only when the final value is proven different.
function shortAnswerVerdict(
  solver: string,
  answer: string,
  accepted: string[],
  unit: string | null,
): CrossCheckVerdict {
  const final = compareValues(solver, answer, { a: "machine", b: "machine", unit });
  if (final === "equal") return "agree";
  const matches = (form: string) =>
    compareValues(solver, form, { a: "machine", unit }) === "equal";
  if (accepted.some(matches)) return "agree";
  return final === "different" ? "disagree" : "unknown";
}

/** The stem as a reader without the drawing needs it: the figure follows in words. */
export function stemWithFigure(version: Pick<CurrentVersion, "stemMd" | "figure">) {
  return version.figure
    ? `${version.stemMd}\n\nGambar pada soal: ${figureAlt(version.figure)}`
    : version.stemMd;
}

/** The value of pi a stored version states, in its stem or its stimulus. */
export const versionPi = (version: CurrentVersion) =>
  piContext(
    {
      stem_md: version.stemMd,
      options: version.options,
      correctLabel: version.answer.correctLabel,
      answer: version.answer,
    },
    version.stimulus ? stimulusText(version.stimulus) : undefined,
  );

export async function crossCheckVersion(
  gateway: ReturnType<typeof createGateway>,
  stored: CurrentVersion,
  options: SolveIndependentOptions & { dataClass: DataClass },
): Promise<CrossCheckResult> {
  const { dataClass, ...call } = options;
  // A question of a set cannot be solved without its stimulus.
  const stem = stemWithFigure(stored);
  const version = {
    ...stored,
    stemMd: stored.stimulus ? `${stimulusText(stored.stimulus)}\n\n${stem}` : stem,
  };
  const pi = versionPi(version);
  // The solver's answer, read as the question's own when only the value of pi differs.
  const read = (machine: string) => asKeyed(machine, pi, version.answer.machine);
  const readKeyed = (label: string | null, machine: string) =>
    label === version.answer.correctLabel ? read(machine) : machine;
  return matchType<TypeTag, Promise<CrossCheckResult>>(
    { type: version.type },
    {
      multiple_choice: async () => {
        const result = await solveIndependent(
          gateway,
          {
            questionStemMd: version.stemMd,
            optionTexts_md: optionTexts(version),
            dataClass,
          },
          call,
        );
        const { correctLabel, answer } = result.value;
        return {
          provider: result.provider,
          model: result.model,
          verdict: crossCheckVerdict({
            solverLabel: correctLabel,
            solverMachine: readKeyed(correctLabel, answer.machine),
            questionLabel: version.answer.correctLabel ?? "",
            questionMachine: version.answer.machine,
            questionResults: keyedResults(version),
          }),
          details: { correctLabel, machine: clampText(answer.machine, 100) },
        };
      },
      // Both tiers are solved; either one the solver keys differently is a contradiction.
      two_tier: async () => {
        const stored = readStoredBody(version.type, {
          stemMd: version.stemMd,
          options: version.options,
          answer: version.answer,
          explanationMd: "",
          steps: [],
          parts: version.parts,
        });
        const reason = stored?.type === "two_tier" ? stored.reason : null;
        const result = await solveTwoTier(
          gateway,
          {
            questionStemMd: version.stemMd,
            optionTexts_md: optionTexts(version),
            reasonTexts_md: labelled(
              reason?.options.map((o) => [o.label, o.textMd]) ?? [],
            ),
            dataClass,
          },
          call,
        );
        const { correctLabel, reasonLabel, answer } = result.value;
        const verdict = crossCheckVerdict({
          solverLabel: correctLabel,
          solverMachine: readKeyed(correctLabel, answer.machine),
          questionLabel: version.answer.correctLabel ?? "",
          questionMachine: version.answer.machine,
          questionResults: keyedResults(version),
        });
        return {
          provider: result.provider,
          model: result.model,
          verdict: reason && reasonLabel !== reason.correctLabel ? "disagree" : verdict,
          details: {
            correctLabel,
            reasonLabel,
            machine: clampText(answer.machine, 100),
          },
        };
      },
      // Agreement only when every premise is matched with the same response.
      matching: async () => {
        const stored = readStoredBody(version.type, {
          stemMd: version.stemMd,
          options: version.options,
          answer: version.answer,
          explanationMd: "",
          steps: [],
          parts: version.parts,
        });
        const body = stored?.type === "matching" ? stored : null;
        const premises = body?.premises ?? [];
        const result = await solveMatching(
          gateway,
          {
            questionStemMd: version.stemMd,
            premiseTexts_md: premises.map((p) => p.textMd),
            responseTexts_md: body?.responses ?? [],
            dataClass,
          },
          call,
        );
        const { pairs } = result.value;
        return {
          provider: result.provider,
          model: result.model,
          verdict: premises.every((p, i) => pairs[i] === p.response)
            ? "agree"
            : "disagree",
          details: { machine: clampText(pairs.join(","), 100) },
        };
      },
      // The final result only: the key points are the teacher's to judge.
      essay: async () => {
        const stored = readStoredBody(version.type, {
          stemMd: version.stemMd,
          options: version.options,
          answer: version.answer,
          explanationMd: "",
          steps: [],
          parts: version.parts,
        });
        const unit = stored?.type === "essay" ? stored.unit : null;
        const result = await solveShortAnswer(
          gateway,
          { questionStemMd: version.stemMd, unit, essay: true, dataClass },
          call,
        );
        const { machine } = result.value.answer;
        return {
          provider: result.provider,
          model: result.model,
          verdict: shortAnswerVerdict(read(machine), version.answer.machine, [], unit),
          details: { machine: clampText(machine, 100) },
        };
      },
      short_answer: async () => {
        const stored = readStoredBody(version.type, {
          stemMd: version.stemMd,
          options: version.options,
          answer: version.answer,
          explanationMd: "",
          steps: [],
          parts: version.parts,
        });
        const body = stored?.type === "short_answer" ? stored : null;
        const result = await solveShortAnswer(
          gateway,
          { questionStemMd: version.stemMd, unit: body?.unit ?? null, dataClass },
          call,
        );
        const { machine } = result.value.answer;
        return {
          provider: result.provider,
          model: result.model,
          verdict: shortAnswerVerdict(
            read(machine),
            version.answer.machine,
            body?.accepted ?? [],
            body?.unit ?? null,
          ),
          details: { machine: clampText(machine, 100) },
        };
      },
      complex_choice: async () => {
        const stored = readStoredBody(version.type, {
          stemMd: version.stemMd,
          options: version.options,
          answer: version.answer,
          explanationMd: "",
          steps: [],
          parts: version.parts,
        });
        const body = stored?.type === "complex_choice" ? stored : null;
        const variant = body?.variant ?? "true_false";
        const statements = body?.statements ?? [];
        const result = await solveComplexChoice(
          gateway,
          {
            questionStemMd: version.stemMd,
            multiSelect: variant === "multi_select",
            statementTexts_md: statements.map((s) => s.textMd),
            dataClass,
          },
          call,
        );
        const { truths } = result.value;
        const agrees = statements.every((s, i) => truths[i] === s.correct);
        return {
          provider: result.provider,
          model: result.model,
          verdict: agrees ? "agree" : "disagree",
          details: {
            machine: truths
              .map((truth) => statementWord(variant, truth))
              .join(",")
              .toLowerCase(),
          },
        };
      },
    },
  );
}

// A passing claim of a short answer counts only when it is about the answer: it computes it, or
// solves for it. Without options nothing else ties the claims to the key.
function isAboutAnswer(result: ClaimResult, answer: string): boolean {
  const { claim } = result;
  const same = (value: string) =>
    compareValues(value, answer, { a: "machine", b: "machine" }) === "equal";
  switch (claim.type) {
    case "numeric_eval":
      return same(claim.expected);
    case "equation_solution":
      return claim.solutions.some(same);
    case "expression_equivalent":
      return same(claim.a) || same(claim.b);
    case "choice_matches_answer":
    case "statement_truth":
      return false;
  }
}

/** The claim results that decide the status of a version of `type`. */
export function decidingClaims(
  type: BuiltQuestionType,
  results: ClaimResult[],
  answer: string,
): ClaimResult[] {
  const aboutAnswer = () =>
    results.filter((result) => result.status !== "pass" || isAboutAnswer(result, answer));
  // The numbers decide only when they settle every statement or pair; one left open and the
  // second solve has the say.
  const everyPart = () =>
    results.every((result) => result.status === "pass")
      ? results
      : results.filter((result) => result.status !== "pass");
  return matchType<TypeTag, ClaimResult[]>(
    { type },
    {
      multiple_choice: () => results,
      two_tier: () => results,
      short_answer: aboutAnswer,
      // The same rule: without options only a claim about the answer counts.
      essay: aboutAnswer,
      complex_choice: everyPart,
      matching: everyPart,
    },
  );
}
