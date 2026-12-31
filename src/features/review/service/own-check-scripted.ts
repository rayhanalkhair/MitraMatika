// The scripted AI of the tests and the local demo, for the check of an own question: it has no way
// to solve one, so it is built from the stored version. It agrees, disagrees for a stem with the
// word BEDA, and is unavailable for one with GAGAL.
import { setTimeout as sleep } from "node:timers/promises";
import type { CurrentVersion } from "@/features/generation";
import {
  OPTION_LABELS,
  isReviewableComplexChoiceBody,
  isReviewableMatchingBody,
  isReviewableTwoTierBody,
  readStoredBody,
} from "@/features/question-types";
import { AiProviderError, createGateway, defaultRouting } from "@/lib/ai";
import { createFakeAiBudget } from "@/lib/ai/runtime";

// Long enough to see the question "being checked".
const THINKING_MS = 1_500;

export function scriptedOwnCheckAnswer(version: CurrentVersion): object {
  const wrong = /\bBEDA\b/.test(version.stemMd);
  const body = readStoredBody(version.type, {
    stemMd: version.stemMd,
    options: version.options,
    answer: version.answer,
    explanationMd: "",
    steps: [],
    parts: version.parts,
  });
  const steps = ["Dihitung."];

  if (body?.type === "complex_choice" && isReviewableComplexChoiceBody(body)) {
    return { truths: body.statements.map((s) => s.correct !== wrong), steps };
  }
  if (body?.type === "matching" && isReviewableMatchingBody(body)) {
    const pairs = body.premises.map((p) => p.response);
    return { pairs: wrong ? [...pairs.slice(1), pairs[0]] : pairs, steps };
  }
  const machine = wrong ? "999" : version.answer.machine;
  const answer = { display_md: machine, machine };
  const key = version.answer.correctLabel;
  if (key === undefined) return { answer, steps };
  return {
    correctLabel: wrong ? OPTION_LABELS.find((label) => label !== key) : key,
    ...(body?.type === "two_tier" && isReviewableTwoTierBody(body)
      ? { reasonLabel: body.reason.correctLabel }
      : {}),
    answer,
    steps,
  };
}

export function scriptedOwnCheckGateway(
  version: CurrentVersion,
  thinkingMs = THINKING_MS,
) {
  return createGateway({
    routing: defaultRouting,
    budget: createFakeAiBudget(),
    providers: {
      groq: {
        name: "groq",
        complete: async () => {
          await sleep(thinkingMs);
          if (/\bGAGAL\b/.test(version.stemMd)) {
            throw new AiProviderError("unavailable", "Layanan AI tidak tersedia.");
          }
          return {
            text: JSON.stringify(scriptedOwnCheckAnswer(version)),
            usage: { inputTokens: 100, outputTokens: 50 },
          };
        },
      },
    },
  });
}
