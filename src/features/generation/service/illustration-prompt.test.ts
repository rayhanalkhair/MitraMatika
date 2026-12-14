import { describe, expect, it } from "vitest";
import { illustrationPrompt } from "./illustration-prompt";

describe("illustrationPrompt", () => {
  it("is the fixed template around the English of the listed words", () => {
    expect(illustrationPrompt(["kebun", "pohon"])).toBe(
      "Simple flat illustration for a school worksheet, soft colours, plain background. Show these things: garden, tree. Absolutely no text, no letters, no numbers, no labels, no diagrams.",
    );
  });

  it("drops anything that is not on the list, whoever passes it", () => {
    const prompt = illustrationPrompt(["kebun", "Budi", "125 cm", "rumah Siti"]);
    expect(prompt).toContain("Show these things: garden.");
    expect(prompt).not.toContain("kebun");
    expect(prompt).not.toMatch(/Budi|Siti|\d/);
  });

  it("is nothing without a listed word", () => {
    expect(illustrationPrompt(["Budi"])).toBeNull();
    expect(illustrationPrompt([])).toBeNull();
  });
});
