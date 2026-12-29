import { describe, expect, it } from "vitest";
import { buildGenerateMcPrompt } from "../generate-mc.id";
import { withStimulusSetRules } from "./stimulus-set";

const params = {
  grade: 8 as const,
  topicTitle: "T",
  topicScopeNotes: "S",
  difficulty: "sedang" as const,
  count: 4,
  dataClass: "C0" as const,
};

describe("the stimulus set prompt", () => {
  it("asks for one shared stimulus beside the type's own questions", () => {
    const base = buildGenerateMcPrompt(params);
    const set = withStimulusSetRules(base, false);
    expect(set.system).toBe(base.system);
    expect(set.prompt.startsWith(base.prompt)).toBe(true);
    expect(set.prompt).toContain('"stimulus"');
    expect(set.prompt).toContain("Stimulus berupa teks saja");
  });

  it("lets the stimulus carry a figure when figures are on", () => {
    const set = withStimulusSetRules(buildGenerateMcPrompt(params), true);
    expect(set.prompt).toContain('"stimulus.figure"');
    expect(set.prompt).not.toContain("Stimulus berupa teks saja");
  });

  it("keeps tables out of the text when figures are on", () => {
    const set = withStimulusSetRules(buildGenerateMcPrompt(params), true);
    expect(set.prompt).toContain("Jangan menulis tabel Markdown di body_md");
  });

  it("asks for a small Markdown table when figures are off", () => {
    const set = withStimulusSetRules(buildGenerateMcPrompt(params), false);
    expect(set.prompt).toContain("paling banyak 6 kolom dan 10 baris");
  });
});
