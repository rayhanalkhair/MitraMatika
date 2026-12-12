import { describe, expect, it } from "vitest";
import { questionTypes, type BuiltQuestionType } from "@/features/question-types";
import {
  generateBatchOf,
  generationPromptVersion,
  regenerationOf,
} from "./generate-by-type";
import { stemWithFigure } from "./cross-check";
import { batchCapacity } from "./plan-batches";
import { buildGenerateMcPrompt, materialContextBudget } from "./prompts/generate-mc.id";
import { estimateTokens } from "./material-context";
import { FIGURE_RULES } from "./prompts/figure-rules.id";
import { FIGURE_PROMPT_TOKENS, GENERATE_QUOTA, outputReservation } from "./quota";
import { questionJson } from "./test-support";

const params = {
  grade: 8 as const,
  topicTitle: "Lingkaran",
  topicScopeNotes: "Keliling dan luas.",
  difficulty: "sedang" as const,
  count: 1,
  dataClass: "C0" as const,
};

const figure = { kind: "circle", radius: { label: "7 cm" } };
const answer = () => ({
  questions: [{ ...JSON.parse(JSON.stringify(questionJson(1))), figure }],
});

// A gateway that returns what the model would, through the call's own parser.
const gateway = {
  generate: ({ parse }: { parse: (raw: unknown) => unknown }) =>
    Promise.resolve({ provider: "x", model: "y", value: parse(answer()) }),
} as never;

describe("figures in generation", () => {
  it("tells the model about figures only when they are on", () => {
    expect(buildGenerateMcPrompt(params).prompt).not.toContain('"figure"');
    const on = buildGenerateMcPrompt({ ...params, figures: true }).prompt;
    expect(on).toContain('"figure"');
    expect(on).toContain("bukan SVG");
  });

  it("reserves at least what the rules cost, and keeps five pilihan ganda to a call", () => {
    expect(estimateTokens(FIGURE_RULES)).toBeLessThanOrEqual(FIGURE_PROMPT_TOKENS);
    expect(batchCapacity("multiple_choice", GENERATE_QUOTA.perMinute, true)).toBe(5);
  });

  it("records the figure rules in the prompt version", () => {
    expect(generationPromptVersion("multiple_choice", params)).not.toContain("figure");
    expect(
      generationPromptVersion("multiple_choice", { ...params, figures: true }),
    ).toContain("+figure-rules.id@1");
  });

  it("drops a figure nobody asked for", async () => {
    const off = await generateBatchOf("multiple_choice", gateway, params);
    expect(off.value.questions[0].figure).toBeUndefined();
    const on = await generateBatchOf("multiple_choice", gateway, {
      ...params,
      figures: true,
    });
    expect(on.value.questions[0].figure).toEqual({ spec: figure });

    const input = { previousStemMd: "Soal lama.", hint: undefined };
    const regenerated = (figures: boolean) =>
      regenerationOf("multiple_choice", {
        ...input,
        pack: { ...params, figures },
      } as never).parse(answer()).questions[0].figure;
    expect(regenerated(false)).toBeUndefined();
    expect(regenerated(true)).toEqual({ spec: figure });
  });

  it("gives a reader without the drawing the figure in words", () => {
    expect(stemWithFigure({ stemMd: "Hitung.", figure: null })).toBe("Hitung.");
    expect(
      stemWithFigure({ stemMd: "Hitung.", figure: { ...figure, kind: "circle" } }),
    ).toBe("Hitung.\n\nGambar pada soal: Lingkaran, jari-jari 7 cm.");
  });

  it.each(Object.keys(questionTypes) as BuiltQuestionType[])(
    "keeps a full %s batch with figures inside one minute",
    (type) => {
      const count = batchCapacity(type, GENERATE_QUOTA.perMinute, true);
      expect(outputReservation(type, count, true)).toBeGreaterThan(
        outputReservation(type, count),
      );
      // Prompt, figure rules and the least material still fit.
      expect(materialContextBudget(count, type, true)).toBeGreaterThanOrEqual(800);
    },
  );
});
