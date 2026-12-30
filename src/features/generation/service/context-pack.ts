import type { TopicDetail } from "@/features/curriculum";
import { stimulusText, type StimulusContent } from "@/features/question-types";
import type { CognitiveLevel } from "@/lib/question-types";
import { levelSlots } from "./level-slots";
import type { GenerateMcParams } from "./prompts/generate-mc.id";
import type { GenerationParams } from "./request-params";

// The prompt input for one request, or for one batch of it: the topic's title, scope notes and TP.
// A batch asks for its own `count` and carries its slice of the level targets, which were worked
// out once over the whole request (plan-batches.ts); without a batch the request is one call. The
// data class is C0 because the prompt holds curriculum text only (no teacher material, no student
// data).
export function buildContextPack(
  topic: TopicDetail,
  params: Pick<GenerationParams, "difficulty" | "quantity"> &
    Partial<Pick<GenerationParams, "style" | "levels" | "figures" | "pictures">>,
  batch?: {
    count: number;
    levels: CognitiveLevel[];
    variant?: string;
    stimulusSet?: boolean;
    // False: this batch draws no figure.
    figures?: boolean;
  },
): GenerateMcParams {
  const count = batch?.count ?? params.quantity;
  return {
    ...(params.style ? { style: params.style } : {}),
    ...(params.figures === "auto" && batch?.figures !== false ? { figures: true } : {}),
    ...(params.pictures ? { pictures: true } : {}),
    ...(batch?.stimulusSet ? { stimulusSet: true } : {}),
    ...(batch
      ? { levels: batch.levels }
      : params.levels
        ? { levels: levelSlots(params.levels, params.quantity) }
        : {}),
    ...(batch?.variant ? { variant: batch.variant } : {}),
    grade: topic.grade,
    topicTitle: topic.title,
    topicScopeNotes: topic.scopeNotes,
    objectives: topic.objectives.map((objective) => ({
      code: objective.code,
      text: objective.text,
    })),
    difficulty: params.difficulty,
    count,
    dataClass: "C0",
  };
}

/**
 * The prompt input of a call that writes ONE question again. A question of a set keeps its
 * stimulus: the model reads it, writes no new one and draws no figure of its own.
 */
export function packForReplacement(
  pack: GenerateMcParams,
  stimulus: StimulusContent | null,
): GenerateMcParams {
  const single = { ...pack, stimulusSet: false };
  return stimulus
    ? { ...single, figures: false, stimulus: stimulusText(stimulus) }
    : single;
}
