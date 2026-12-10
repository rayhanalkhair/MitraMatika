import { describe, expect, it } from "vitest";
import { generateHref } from "./generate-href";

describe("generateHref", () => {
  it("carries the isian singkat rows with the total", () => {
    expect(generateHref("spldv", 5)).toBe("/generate?topic=spldv&count=5");
    expect(generateHref("spldv", 5, { shortAnswer: 2, hitungan: 1 })).toBe(
      "/generate?topic=spldv&count=5&isian=2&hitungan=1",
    );
  });

  it("never asks for more rows than questions", () => {
    expect(generateHref("spldv", 2, { shortAnswer: 3, hitungan: 4 })).toBe(
      "/generate?topic=spldv&count=2&isian=2",
    );
  });
});
