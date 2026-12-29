import { questionTypes, type BuiltQuestionType } from "@/features/question-types";
import type { CognitiveLevel } from "@/lib/question-types";
import { levelSlots } from "./level-slots";
import {
  GENERATE_QUOTA,
  MATERIAL_FLOOR_TOKENS,
  outputReservation,
  PROMPT_RESERVE_TOKENS,
  FIGURE_PROMPT_TOKENS,
  STIMULUS_OUTPUT_TOKENS,
} from "./quota";
import type { GenerationParams } from "./request-params";

/** The most questions one model call writes (D-050). */
export const MAX_BATCH_SIZE = 5;

export interface BatchPlan {
  /** Position in the request, from 0. Stored on each question as `batch_no` (index + 1). */
  index: number;
  type: GenerationParams["composition"][number]["type"];
  variant?: string;
  /** One stimulus with its questions; kept whole. */
  stimulusSet: boolean;
  /** False on a set too large for one call to afford figures as well. */
  figures?: boolean;
  /** The request-wide position of the batch's first question, from 0. */
  start: number;
  count: number;
  /** The target level of each question of the batch, from the slots of the whole request. */
  levels: CognitiveLevel[];
}

/**
 * How many questions of a type fit one batch: the batch limit, and so that the model's tokens for
 * the batch, and the output reserved for it beside the prompt and some material, stay inside the
 * per-minute budget. At least one.
 */
export function batchCapacity(
  type: BuiltQuestionType,
  perMinute: number,
  figures = false,
): number {
  const perQuestion = questionTypes[type].tokensPerQuestion;
  const prompt = PROMPT_RESERVE_TOKENS + (figures ? FIGURE_PROMPT_TOKENS : 0);
  const forOutput = perMinute - prompt - MATERIAL_FLOOR_TOKENS;
  return Math.max(
    1,
    Math.min(
      MAX_BATCH_SIZE,
      Math.floor(perMinute / perQuestion),
      Math.floor(forOutput / outputReservation(type, 1, figures)),
    ),
  );
}

/**
 * The questions of one type a stimulus set can hold: one call writes the stimulus and all of them.
 * Its questions draw no figure of their own, the stimulus does.
 */
export function setCapacity(
  type: BuiltQuestionType,
  perMinute: number,
  figures: boolean,
): number {
  const prompt = PROMPT_RESERVE_TOKENS + (figures ? FIGURE_PROMPT_TOKENS : 0);
  const forOutput = perMinute - prompt - MATERIAL_FLOOR_TOKENS - STIMULUS_OUTPUT_TOKENS;
  return Math.max(
    0,
    Math.min(
      MAX_BATCH_SIZE,
      Math.floor(perMinute / questionTypes[type].tokensPerQuestion),
      Math.floor(forOutput / outputReservation(type, 1)),
    ),
  );
}

/**
 * The batches of a request, in order: each composition row is cut into chunks of at most the
 * capacity of its type, a stimulus set is one batch, and a batch never holds two types. Level targets are worked out once over
 * the whole request (largest remainder) and handed out in the same order, so the mix is right for
 * the request and not per batch. Pure and deterministic: a resumed job rebuilds the same plan.
 */
export function planBatches(
  params: Pick<GenerationParams, "composition" | "levels" | "quantity"> &
    Partial<Pick<GenerationParams, "figures">>,
  options: { perMinute?: number } = {},
): BatchPlan[] {
  const perMinute = options.perMinute ?? GENERATE_QUOTA.perMinute;
  const slots = levelSlots(params.levels, params.quantity);
  const plan: BatchPlan[] = [];
  let start = 0;
  const figures = params.figures === "auto";
  for (const row of params.composition) {
    const capacity =
      row.stimulusSet === true ? row.count : batchCapacity(row.type, perMinute, figures);
    const textOnly =
      row.stimulusSet === true &&
      figures &&
      setCapacity(row.type, perMinute, true) < row.count;
    for (let done = 0; done < row.count; done += capacity) {
      const count = Math.min(capacity, row.count - done);
      plan.push({
        index: plan.length,
        type: row.type,
        ...(row.variant ? { variant: row.variant } : {}),
        stimulusSet: row.stimulusSet === true,
        ...(textOnly ? { figures: false } : {}),
        start,
        count,
        levels: slots.slice(start, start + count),
      });
      start += count;
    }
  }
  return plan;
}

/**
 * One extra batch for each batch that came out short, never for a stimulus set. Its index follows
 * the plan's, so its `batch_no` is its own and says which batch it fills.
 */
export function planTopUps(
  plan: readonly BatchPlan[],
  drafts: readonly { batchNo: number; level: string | null }[],
): BatchPlan[] {
  return plan.flatMap((batch) => {
    const saved = drafts.filter((draft) => draft.batchNo === batch.index + 1);
    const count = batch.count - saved.length;
    if (batch.stimulusSet || count <= 0) return [];
    const levels = [...batch.levels];
    for (const { level } of saved) {
      const at = levels.findIndex((target) => target === level);
      if (at >= 0) levels.splice(at, 1);
    }
    return [
      {
        ...batch,
        index: plan.length + batch.index,
        start: batch.start + saved.length,
        count,
        levels: levels.slice(0, count),
      },
    ];
  });
}
