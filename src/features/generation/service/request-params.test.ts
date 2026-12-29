import { describe, expect, it } from "vitest";
import { generationParamsSchema } from "./request-params";

// The shape written before params v2 (rows that may still be queued, and every old one).
const v1 = {
  grade: 8,
  topicId: "44444444-4444-4444-8444-444444444444",
  topicStableKey: "spldv",
  topicTitle: "SPLDV",
  curriculumVersionId: "33333333-3333-4333-8333-333333333333",
  type: "multiple_choice",
  quantity: 5,
  difficulty: "sedang",
};

const base: Record<string, unknown> = { ...v1 };
delete base.type;
const v2 = {
  ...base,
  version: 2,
  style: "langsung",
  figures: "off",
  levels: { lots: 0, mots: 0, hots: 100 },
  composition: [{ type: "multiple_choice", count: 5 }],
};

const accepts = (value: unknown) => generationParamsSchema.safeParse(value).success;

describe("generationParamsSchema", () => {
  it("reads a v2 row as it was written", () => {
    expect(generationParamsSchema.parse(v2)).toEqual(v2);
  });

  it("maps a v1 row to v2 with one multiple-choice row and the defaults", () => {
    expect(generationParamsSchema.parse(v1)).toEqual({
      ...base,
      version: 2,
      style: "kontekstual",
      figures: "off",
      levels: { lots: 20, mots: 40, hots: 40 },
      composition: [{ type: "multiple_choice", count: 5 }],
    });
  });

  it("accepts a whole request of 20 questions", () => {
    expect(accepts({ ...v1, quantity: 20 })).toBe(true);
    expect(
      accepts({
        ...v2,
        quantity: 20,
        composition: [{ type: "multiple_choice", count: 20 }],
      }),
    ).toBe(true);
  });

  it("reads its own output again", () => {
    const once = generationParamsSchema.parse(v1);
    expect(generationParamsSchema.parse(once)).toEqual(once);
  });

  it.each([
    ["grade 7", { grade: 7 }],
    ["quantity 0", { quantity: 0 }],
    ["quantity 21", { quantity: 21 }],
    ["fractional quantity", { quantity: 2.5 }],
    ["unknown difficulty", { difficulty: "gampang" }],
    ["topic id that is not a uuid", { topicId: "spldv" }],
    ["missing curriculum version", { curriculumVersionId: undefined }],
  ])("rejects %s in either version", (_name, patch) => {
    expect(accepts({ ...v1, ...patch })).toBe(false);
    expect(accepts({ ...v2, ...patch })).toBe(false);
  });

  it.each([
    ["an unknown style", { style: "cerita" }],
    ["an unknown figure mode", { figures: "always" }],
    ["levels that do not add up to 100", { levels: { lots: 20, mots: 40, hots: 30 } }],
    ["a negative level share", { levels: { lots: -10, mots: 60, hots: 50 } }],
    ["no composition", { composition: [] }],
    ["a type that is not built", { composition: [{ type: "poll", count: 5 }] }],
    ["a total that is not the sum of the rows", { quantity: 3 }],
    ["an unknown version", { version: 3 }],
  ])("rejects v2 with %s", (_name, patch) => {
    expect(accepts({ ...v2, ...patch })).toBe(false);
  });

  const set = (type: string, count: number) => ({
    quantity: count,
    composition: [{ type, count, stimulusSet: true }],
  });

  it("accepts a stimulus set of 3 up to its type's size", () => {
    expect(accepts({ ...v2, ...set("multiple_choice", 5) })).toBe(true);
    expect(accepts({ ...v2, ...set("essay", 3) })).toBe(true);
  });

  it.each([
    ["two questions", set("multiple_choice", 2)],
    ["more questions than one call writes", set("essay", 4)],
    ["six questions", set("multiple_choice", 6)],
  ])("rejects a stimulus set of %s", (_name, patch) => {
    expect(accepts({ ...v2, ...patch })).toBe(false);
  });

  it("rejects another question type in a v1 row", () => {
    expect(accepts({ ...v1, type: "poll" })).toBe(false);
  });

  it("rejects the empty params of a request created by hand", () => {
    expect(accepts({})).toBe(false);
  });
});
