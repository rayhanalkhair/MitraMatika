// @vitest-environment jsdom
// Where a teacher reads an answer, its rule stands under it in the words of the printed key.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { renderWithIntl } from "@/test/intl";
import type { AnswerRules } from "@/lib/answer-rules";
import type { ReviewQuestion } from "../service/review";
import { QuestionCard } from "./QuestionCard";
import { VersionCompare } from "./VersionCompare";

afterEach(cleanup);

const ROUND: AnswerRules = { exactness: { kind: "round", places: 2 }, unit: "required" };
const NEAR: AnswerRules = {
  exactness: { kind: "tolerance", amount: "0.5" },
  unit: "optional",
};
const ROUND_CM = "Dibulatkan sampai 2 desimal. Satuan wajib ditulis: cm.";
const NEAR_CM = "Boleh selisih sampai 0,5. Satuan tidak wajib ditulis.";
const ANY_RULE = /Jawaban harus tepat|Dibulatkan|Boleh selisih|Tanpa aturan/;

const base = {
  questionId: "q1",
  versionId: "v1",
  versionNo: 1,
  rowVersion: 1,
  decision: "draft" as const,
  override: false,
  banked: false,
  difficulty: "sedang" as const,
  stemMd: "Berapa panjangnya?",
  answerDisplayMd: "7,33",
  explanationMd: "Bagi.",
  steps: [],
  sources: [],
  verification: {
    status: "terverifikasi" as const,
    checked: true,
    checks: [],
    crossCheck: null,
    regenerated: false,
    regenerationFailed: false,
  },
};
const short: ReviewQuestion = {
  ...base,
  type: "short_answer",
  hitungan: false,
  unit: "cm",
  accepted: [],
};
const essay: ReviewQuestion = {
  ...base,
  type: "essay",
  keyPoints: ["Membagi."],
  unit: "cm",
};
const choice: ReviewQuestion = {
  ...base,
  type: "multiple_choice",
  options: [
    { label: "A", textMd: "3" },
    { label: "B", textMd: "4" },
    { label: "C", textMd: "5" },
    { label: "D", textMd: "6" },
  ],
  correctLabel: "B",
};

const ruled = (
  question: ReviewQuestion,
  answerRules: AnswerRules,
  unit: string | null = "cm",
) => ({ ...question, answerRules, unit }) as ReviewQuestion;

function card(question: ReviewQuestion) {
  const view = renderWithIntl(
    <QuestionCard number={1} question={question} jobState="finished" />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Kunci dan pembahasan" }));
  return view;
}

describe.each([
  ["short_answer", short],
  ["essay", essay],
])("the key of a %s", (_type, question) => {
  it("states the rule in Indonesian under the answer", () => {
    card(ruled(question, ROUND));
    const line = screen.getByText(ROUND_CM);
    expect(line.getAttribute("lang")).toBe("id");
    expect(line.parentElement?.textContent).toContain("7,33");
  });

  it("says nothing of units when the question has none", () => {
    card(ruled(question, ROUND, null));
    expect(screen.getByText("Dibulatkan sampai 2 desimal.")).toBeTruthy();
    expect(screen.queryByText(/Satuan/)).toBeNull();
  });

  it("is unchanged without a rule", () => {
    card(question);
    expect(screen.queryByText(ANY_RULE)).toBeNull();
  });

  it("has no axe violations with a rule (colour contrast excluded)", async () => {
    const { container } = card(ruled(question, ROUND));
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});

it("draws no rule line on another type", () => {
  card({ ...choice, answerRules: ROUND, unit: "cm" } as ReviewQuestion);
  expect(screen.queryByText(ANY_RULE)).toBeNull();
});

describe("the answer line of an isian singkat", () => {
  const line = () => screen.getByText("Jawaban:").parentElement!;

  it("asks for the unit in place of naming it when it must be written", () => {
    card(ruled(short, ROUND));
    expect(line().textContent).toBe("Jawaban:(tulis satuannya)");
    expect(within(line()).getByText("(tulis satuannya)").getAttribute("lang")).toBe("id");
    expect(screen.queryByText(/Bulatkan sampai/)).toBeNull();
  });

  it.each([
    ["the unit is optional", ruled(short, NEAR)],
    ["there is no rule", short],
  ])("names the unit when %s", (_name, question) => {
    card(question);
    expect(line().textContent).toBe("Jawaban:cm");
  });
});

describe.each([
  ["short_answer", short],
  ["essay", essay],
])("comparing two versions of a %s", (_type, question) => {
  const compare = (previous: ReviewQuestion, current: ReviewQuestion) => {
    const view = renderWithIntl(
      <VersionCompare
        previous={{ ...previous, versionNo: 1 }}
        current={{ ...current, versionNo: 2 }}
        onKeep={vi.fn()}
        onRestore={vi.fn()}
        restoring={false}
      />,
    );
    const [before, after] = screen.getAllByRole("group");
    return { ...view, before: within(before), after: within(after) };
  };

  it("shows each version's rule when only the rule changed", () => {
    const { before, after } = compare(ruled(question, ROUND), ruled(question, NEAR));
    expect(before.getByText(ROUND_CM)).toBeTruthy();
    expect(before.queryByText(NEAR_CM)).toBeNull();
    expect(after.getByText(NEAR_CM)).toBeTruthy();
  });

  it("says in words which version has no rule", async () => {
    const { before, after, container } = compare(question, ruled(question, ROUND));
    expect(before.getByText("Tanpa aturan")).toBeTruthy();
    expect(after.getByText(ROUND_CM)).toBeTruthy();
    expect(after.queryByText("Tanpa aturan")).toBeNull();
    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it("shows the same rule the same way on both sides", () => {
    const { before, after } = compare(ruled(question, ROUND), ruled(question, ROUND));
    expect(before.getByText(ROUND_CM)).toBeTruthy();
    expect(after.getByText(ROUND_CM)).toBeTruthy();
    expect(screen.queryByText("Tanpa aturan")).toBeNull();
  });

  it("is unchanged when neither version has a rule", () => {
    compare(question, question);
    expect(screen.queryByText(ANY_RULE)).toBeNull();
  });
});
