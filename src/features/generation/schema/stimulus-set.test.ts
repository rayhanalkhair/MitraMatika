import { describe, expect, it } from "vitest";
import { parseStimulusSet, STIMULUS_BODY_MAX } from "./stimulus-set";

const questions = (raw: unknown) => raw as { questions: unknown[] };
const set = (stimulus: unknown) => ({ stimulus, questions: [{ stem_md: "S" }] });

describe("parseStimulusSet", () => {
  it("reads the stimulus and hands the questions to the type's parser", () => {
    const parsed = parseStimulusSet(
      set({ kind: "text", body_md: "  Tarif parkir Rp2.000.  " }),
      questions,
    );
    expect(parsed.stimulus).toEqual({ body_md: "Tarif parkir Rp2.000." });
    expect(parsed.questions).toEqual([{ stem_md: "S" }]);
  });

  it("reads a figure as the figure spec", () => {
    const figure = { kind: "table", headers: ["Jam"], rows: [["1"]] };
    const parsed = parseStimulusSet(set({ body_md: "Tarif", figure }), questions);
    expect(parsed.stimulus.figure).toMatchObject({ spec: { kind: "table" } });
  });

  it.each([
    ["no stimulus", undefined],
    ["an empty text", { body_md: "  " }],
    ["a text over the limit", { body_md: "a".repeat(STIMULUS_BODY_MAX + 1) }],
    ["unreadable math", { body_md: "Nilai $\\frac{1$" }],
  ])("refuses %s", (_name, stimulus) => {
    expect(() => parseStimulusSet(set(stimulus), questions)).toThrow();
  });
});
