import { describe, expect, it } from "vitest";
import { illustrationPrompt, illustrationScene } from "./illustration-prompt";

describe("illustrationScene", () => {
  it("keeps the context sentence and drops the question", () => {
    expect(
      illustrationScene(
        "Sebuah kebun berbentuk persegi panjang memiliki panjang $12$ m. Berapakah luas kebun tersebut?",
      ),
    ).toBe("Sebuah kebun berbentuk persegi panjang memiliki panjang");
  });

  it("removes numbers, number words, units, money and names", () => {
    const scene = illustrationScene(
      "Di pasar, Pak Budi Santoso membeli tiga karung beras 25 kg seharga Rp150.000,00 per karung dengan diskon 10%.",
    );
    expect(scene).toBe(
      "Di pasar, Pak membeli karung beras seharga per karung dengan diskon",
    );
    expect(scene).not.toMatch(/\d|Budi|Santoso|tiga|Rp|kg|%/);
  });

  it("removes formulas in any delimiter, tables and markdown marks", () => {
    const scene = illustrationScene(
      "**Sebuah** taman kota berbentuk lingkaran \\(r = 7\\) dengan $$K = 2\\pi r$$ dan `x`.\n\n| a | b |\n|---|---|\n| 1 | 2 |",
    );
    expect(scene).toBe("Sebuah taman kota berbentuk lingkaran dengan dan");
  });

  it("removes addresses and long tokens that are not words", () => {
    const scene = illustrationScene(
      "Seorang guru menulis alamat guru@sekolah.sch.id dan https://contoh.id/x pada papan tulis kelas.",
    );
    expect(scene).not.toMatch(/@|http|contoh/);
    expect(scene).toContain("papan tulis kelas");
  });

  it.each([
    ["a bare instruction", "Hitunglah hasil dari $3x + 2x$."],
    ["only a question", "Berapakah luas persegi dengan sisi 4 cm?"],
    ["a formula alone", "$\\frac{1}{2} + \\frac{1}{3}$"],
    ["too little to draw", "Diketahui $f(x) = 2x$."],
    ["instructions only", "Tentukan nilai x. Jelaskan jawabanmu."],
  ])("has no scene for %s", (_name, stem) => {
    expect(illustrationScene(stem)).toBeNull();
  });

  it("is never longer than 240 characters", () => {
    const scene = illustrationScene(`Sebuah ${"kebun bunga yang indah ".repeat(40)}ada.`);
    expect(scene?.length).toBeLessThanOrEqual(240);
  });
});

describe("illustrationPrompt", () => {
  it("adds the style line that forbids text and numbers", () => {
    const prompt = illustrationPrompt("Sebuah kebun di belakang rumah");
    expect(prompt).toContain("Sebuah kebun di belakang rumah");
    expect(prompt).toMatch(/no text/i);
    expect(prompt).toMatch(/no numbers/i);
    expect(prompt).not.toMatch(/\d/);
  });
});
