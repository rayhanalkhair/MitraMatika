// The checks of a teacher's content judged by the question's answer rule.
import { describe, expect, it } from "vitest";
import type { AnswerRules } from "@/lib/answer-rules";
import { checkDraft, draftNew, type DraftedEdit } from "./draft-question";

// A teacher's key beside a value worked out before, as an edit keeps it.
function draft(key: string, machine: string, accepted: string[] = []): DraftedEdit {
  const drafted = draftNew(
    {
      type: "short_answer",
      stemMd: "Berapa hasil 22 : 3?",
      answerDisplayMd: key,
      unit: "",
      accepted,
      explanationMd: "Hitung.",
      steps: ["Satu.", "Dua."],
    },
    "sedang",
  );
  return {
    ...drafted,
    machine,
    question: { ...drafted.question, answer: { display_md: key, machine } },
  };
}

const check = (drafted: DraftedEdit, rules?: AnswerRules) =>
  checkDraft("short_answer", drafted, {
    figure: null,
    crossVerdict: "unknown",
    rules,
  });

describe("a teacher's answer under its rule", () => {
  it("is contradicted by a key that is not the ruled rounding", () => {
    const drafted = draft("7,33", "22/3");
    expect(check(drafted).contradictions).toEqual([]);
    const ruled = check(drafted, {
      exactness: { kind: "round", places: 1 },
      unit: "required",
    });
    expect(ruled.status).toBe("ketidaksesuaian");
    expect(ruled.contradictions).toEqual([
      "Kunci jawaban tidak dibulatkan sesuai aturan jawaban (sampai 1 desimal).",
    ]);
  });

  it("allows an accepted form within the tolerance, and a key that is the value or its rounding", () => {
    const tolerance: AnswerRules = {
      exactness: { kind: "tolerance", amount: "0.5" },
      unit: "required",
    };
    const drafted = draft("7,4", "7.4", ["7"]);
    expect(check(drafted).status).toBe("ketidaksesuaian");
    expect(check(drafted, tolerance).contradictions).toEqual([]);
    expect(check(draft("7", "7.4"), tolerance).contradictions).toEqual([]);
    expect(check(draft("7,8", "7.4"), tolerance).status).toBe("ketidaksesuaian");
  });
});
