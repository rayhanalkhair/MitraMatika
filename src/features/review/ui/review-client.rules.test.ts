import { describe, expect, it, vi } from "vitest";
import { fetchRequestReview } from "./review-client";

const base = {
  questionId: "q",
  versionId: "v",
  versionNo: 1,
  rowVersion: 1,
  decision: "draft",
  override: false,
  banked: false,
  difficulty: "sedang",
  stemMd: "Soal",
  answerDisplayMd: "7,33",
  explanationMd: "Bagi.",
  steps: [],
  sources: [],
  verification: {
    status: "terverifikasi",
    checked: true,
    checks: [],
    crossCheck: null,
    regenerated: false,
    regenerationFailed: false,
  },
};
const short = {
  ...base,
  type: "short_answer",
  hitungan: false,
  unit: "cm",
  accepted: [],
};
const essay = { ...base, type: "essay", keyPoints: ["Membagi."] };
const RULE = { exactness: { kind: "round", places: 2 }, unit: "required" };

const parse = async (question: object) => {
  const body = { requested: 1, curriculum: null, questions: [question] };
  const result = await fetchRequestReview(
    "r",
    vi.fn().mockResolvedValue(new Response(JSON.stringify(body))),
  );
  if (result.kind !== "ok") throw new Error(result.kind);
  return result.review.questions[0];
};

describe.each([
  ["short_answer", short],
  ["essay", { ...essay, unit: "cm" }],
])("the answer rule of a %s sent to the review page", (_type, question) => {
  it("is kept, with the unit", async () => {
    expect(await parse({ ...question, answerRules: RULE })).toEqual({
      ...question,
      answerRules: RULE,
    });
  });

  it("may be absent", async () => {
    expect(await parse(question)).toEqual(question);
  });

  it.each([
    ["an older shape", "round"],
    ["an unknown kind", { exactness: { kind: "near" }, unit: "required" }],
  ])("is no rule when it is %s", async (_name, answerRules) => {
    const parsed = await parse({ ...question, answerRules });
    expect(parsed).toMatchObject({ questionId: "q" });
    expect("answerRules" in parsed && parsed.answerRules).toBeFalsy();
  });

  it("loses fields this build does not know", async () => {
    const answerRules = {
      exactness: { kind: "round", places: 2, mode: "x" },
      unit: "required",
      since: 2,
    };
    expect(await parse({ ...question, answerRules })).toEqual({
      ...question,
      answerRules: RULE,
    });
  });
});
