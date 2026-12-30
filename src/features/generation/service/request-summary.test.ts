import { describe, expect, it } from "vitest";
import { parseRequestSummary } from "./request-summary";

describe("parseRequestSummary", () => {
  it("reads the stored params", () => {
    expect(
      parseRequestSummary({
        grade: 8,
        topicTitle: "SPLDV",
        quantity: 3,
        difficulty: "sulit",
        topicId: "ignored",
      }),
    ).toEqual({ grade: 8, topicTitle: "SPLDV", quantity: 3, difficulty: "sulit" });
  });

  it("keeps the topic key for links back to Buat Soal when it is stored", () => {
    expect(
      parseRequestSummary({
        topicStableKey: "pythagoras",
        topicTitle: "Teorema Pythagoras",
        quantity: 12,
        difficulty: "sedang",
      }),
    ).toEqual({
      grade: 8,
      topicKey: "pythagoras",
      topicTitle: "Teorema Pythagoras",
      quantity: 12,
      difficulty: "sedang",
    });
    expect(
      parseRequestSummary({
        topicStableKey: 4,
        topicTitle: "A",
        quantity: 1,
        difficulty: "sulit",
      }),
    ).not.toHaveProperty("topicKey");
  });

  it("reads a request of 20", () => {
    expect(
      parseRequestSummary({ topicTitle: "A", quantity: 20, difficulty: "sulit" }),
    ).toMatchObject({ quantity: 20 });
  });

  it.each([
    ["null", null],
    ["a string", "x"],
    ["missing title", { quantity: 3, difficulty: "sulit" }],
    ["a bad quantity", { topicTitle: "A", quantity: 21, difficulty: "sulit" }],
    ["a bad difficulty", { topicTitle: "A", quantity: 3, difficulty: "x" }],
  ])("returns null for %s", (_name, value) => {
    expect(parseRequestSummary(value)).toBeNull();
  });

  it("reads the stored grade, and grade 8 where none is stored", () => {
    const stored = { topicTitle: "A", quantity: 1, difficulty: "sulit" };
    expect(parseRequestSummary({ ...stored, grade: 9 })?.grade).toBe(9);
    expect(parseRequestSummary(stored)?.grade).toBe(8);
  });
});
