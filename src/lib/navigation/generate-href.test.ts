import { describe, expect, it } from "vitest";
import { generateHref } from "./generate-href";

describe("generateHref", () => {
  it.each([7, 9] as const)("keeps grade %i on the way back", (grade) => {
    expect(generateHref(grade, "a b&c", 3)).toBe(
      `/generate?grade=${String(grade)}&topic=a%20b%26c&count=3`,
    );
  });

  it("carries the isian singkat rows with the total", () => {
    expect(generateHref(8, "spldv", 5)).toBe("/generate?grade=8&topic=spldv&count=5");
    expect(generateHref(8, "spldv", 5, { shortAnswer: 2, hitungan: 1 })).toBe(
      "/generate?grade=8&topic=spldv&count=5&isian=2&hitungan=1",
    );
  });

  it("never asks for more rows than questions", () => {
    expect(generateHref(8, "spldv", 2, { shortAnswer: 3, hitungan: 4 })).toBe(
      "/generate?grade=8&topic=spldv&count=2&isian=2",
    );
  });
});

describe("generateHref with PG kompleks rows", () => {
  it("carries each variant under its own name, inside the total", () => {
    expect(generateHref(8, "spldv", 6, { multiSelect: 1, trueFalse: 2, agree: 1 })).toBe(
      "/generate?grade=8&topic=spldv&count=6&pgk=1&bs=2&sesuai=1",
    );
    expect(generateHref(8, "spldv", 2, { shortAnswer: 1, multiSelect: 3 })).toBe(
      "/generate?grade=8&topic=spldv&count=2&isian=1&pgk=1",
    );
  });
});

describe("generateHref with uraian and two-tier rows", () => {
  it("carries each under its own name", () => {
    expect(generateHref(8, "spldv", 4, { essay: 1, twoTier: 2 })).toBe(
      "/generate?grade=8&topic=spldv&count=4&uraian=1&beralasan=2",
    );
  });
});

describe("generateHref with a menjodohkan row", () => {
  it("carries it under its own name", () => {
    expect(generateHref(8, "spldv", 4, { matching: 2 })).toBe(
      "/generate?grade=8&topic=spldv&count=4&jodoh=2",
    );
  });
});
