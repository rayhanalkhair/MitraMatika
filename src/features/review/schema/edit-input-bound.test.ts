// The texts of an own question are rewritten before their limits are checked, so what is too big
// to be accepted must not be rewritten at all.
import { beforeEach, describe, expect, it, vi } from "vitest";

const converted = vi.hoisted(() => vi.fn((text: string) => text));
vi.mock("@/lib/math/plain-math", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  withPlainMath: converted,
}));

import { editFormSchemaFor } from "./edit-input";

const content = {
  stemMd: "x^2",
  options: ["A", "B", "C", "D"].map((label) => ({ label, textMd: label })),
  correctLabel: "A",
  answerDisplayMd: "A",
  explanationMd: "",
  steps: [] as { textMd: string }[],
};
const refused = (over: object) =>
  !editFormSchemaFor(content, true).safeParse({ ...content, ...over }).success;
const rows = (count: number) => Array.from({ length: count }, () => ({ textMd: "y" }));

beforeEach(() => {
  converted.mockClear();
});

describe("bounds before plain maths is read", () => {
  it("does not read a text longer than the largest limit", () => {
    const long = "x".repeat(4_001);
    expect(refused({ stemMd: long })).toBe(true);
    expect(refused({ steps: [{ textMd: long }] })).toBe(true);
    expect(converted).not.toHaveBeenCalledWith(long);
  });

  it.each([
    ["steps", 49],
    ["options", 5],
    ["reasonOptions", 5],
    ["statements", 6],
    ["premises", 7],
    ["responses", 9],
  ])("does not read the rows of %s over its limit", (name, count) => {
    refused({ [name]: rows(count) });
    expect(converted).not.toHaveBeenCalledWith("y");
  });
});
