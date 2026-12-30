import { describe, expect, it } from "vitest";
import { checkFigure } from "@/features/figures/checks";
import { parseFigure, type FigureSpec } from "@/features/figures/spec";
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
  questions: [{ ...questionJson(1), stem_md: "Jari-jarinya $7$ cm.", figure }],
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

  it("allows the figure field beside the example, with a right triangle to copy", () => {
    expect(FIGURE_RULES).toContain("tidak ada di contoh JSON");
    const [example] = /\{"kind":"triangle".*\}/.exec(FIGURE_RULES) ?? [""];
    const parsed = parseFigure(JSON.parse(example));
    expect(parsed).toMatchObject({ ok: true, spec: { rightAngleAt: "B" } });
    expect(checkFigure(JSON.parse(example) as FigureSpec, ["6 dan 8"])).toEqual([]);
  });

  it("reserves at least what the rules cost, and keeps five pilihan ganda to a call", () => {
    expect(estimateTokens(FIGURE_RULES)).toBeLessThanOrEqual(FIGURE_PROMPT_TOKENS);
    expect(batchCapacity("multiple_choice", GENERATE_QUOTA.perMinute, true)).toBe(5);
  });

  it("records the figure rules in the prompt version", () => {
    expect(generationPromptVersion("multiple_choice", params)).not.toContain("figure");
    expect(
      generationPromptVersion("multiple_choice", { ...params, figures: true }),
    ).toContain("+figure-rules.id@3");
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

  const answering = (stem_md: string, drawn: unknown) =>
    ({
      generate: ({ parse }: { parse: (raw: unknown) => unknown }) =>
        Promise.resolve({
          provider: "x",
          model: "y",
          value: parse({ questions: [{ ...questionJson(1), stem_md, figure: drawn }] }),
        }),
    }) as never;

  const unreadable = {
    kind: "triangle",
    points: ["A", "B", "C"],
    sides: [{ length: [] }],
  };
  const wrong = { kind: "circle", radius: { label: "99 cm" } };

  it.each([
    ["cannot be read", unreadable, ["triangle.sides.0.length"]],
    ["disagrees with it", wrong, []],
  ])(
    "drops a figure that %s from a question that needs none",
    async (_, drawn, paths) => {
      const result = await generateBatchOf(
        "multiple_choice",
        answering("Hitung $1 + 1$.", drawn),
        { ...params, figures: true },
      );
      expect(result.value.questions[0].figure).toBeUndefined();
      expect(result.value.unreadable).toEqual(paths);

      const regenerated = regenerationOf("multiple_choice", {
        previousStemMd: "Soal lama.",
        pack: { ...params, figures: true },
      } as never).parse({
        questions: [{ ...questionJson(1), stem_md: "Hitung $1 + 1$.", figure: drawn }],
      });
      expect(regenerated.questions[0].figure).toBeUndefined();
    },
  );

  it.each([
    "Perhatikan gambar berikut. Hitung $1 + 1$.",
    "Perhatikan segitiga di bawah ini.",
    "Diagram batang itu menunjukkan hasil panen.",
    "Berdasarkan tabel tersebut, hitung.",
    "Sketsanya tampak di samping.",
    "Titik A pada bidang koordinat.",
    "Pada bangun berikut ini, hitung luasnya.",
  ])("keeps the figure of a question whose stem points at it: %s", async (stem) => {
    const result = await generateBatchOf("multiple_choice", answering(stem, unreadable), {
      ...params,
      figures: true,
    });
    expect(result.value.questions[0].figure).toMatchObject({
      paths: ["triangle.sides.0.length"],
    });
  });

  it("names a path by its kind only when the kind is one it knows", async () => {
    const result = await generateBatchOf(
      "multiple_choice",
      answering("Hitung $1 + 1$.", { kind: "Rahasia Budi" }),
      { ...params, figures: true },
    );
    expect(result.value.unreadable).toEqual(["unknown.kind"]);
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
