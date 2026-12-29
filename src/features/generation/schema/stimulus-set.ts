// The shared stimulus of a set (D-051), as the model sends it beside the set's questions. The kind
// stored with it is worked out from the figure, so whatever the model says about it is ignored.
import { z } from "zod";
import { figureField } from "@/features/question-types/figure-field";
import { STIMULUS_BODY_MAX } from "@/features/question-types/stimulus";
import { normalizeAiText } from "@/lib/normalize-ai-text";
import { findInvalidMathSpans } from "../service/katex-check";

export { STIMULUS_BODY_MAX };

export const generatedStimulusSchema = z.object({
  body_md: z.string().trim().min(1).max(STIMULUS_BODY_MAX).transform(normalizeAiText),
  figure: figureField,
});

export type GeneratedStimulus = z.infer<typeof generatedStimulusSchema>;

/** A set answer: its stimulus, and its questions read by the parser of their type. */
export function parseStimulusSet<Batch extends object>(
  raw: unknown,
  parseQuestions: (raw: unknown) => Batch,
): Batch & { stimulus: GeneratedStimulus } {
  const answer = z
    .object({ stimulus: generatedStimulusSchema, questions: z.unknown() })
    .parse(raw);
  const invalid = findInvalidMathSpans(answer.stimulus.body_md);
  if (invalid.length > 0) {
    throw new Error(
      `Ditemukan notasi matematika yang tidak valid: ${invalid.join(", ")}`,
    );
  }
  return {
    ...parseQuestions({ questions: answer.questions }),
    stimulus: answer.stimulus,
  };
}
