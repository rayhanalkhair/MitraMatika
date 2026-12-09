// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import type { ReviewQuestion } from "../service/review";
import { filterCounts, matchesFilter, ReviewFilters } from "./ReviewFilters";

afterEach(cleanup);

const q = (
  status: ReviewQuestion["verification"]["status"],
  over: Partial<ReviewQuestion> = {},
  checked = true,
): ReviewQuestion =>
  ({
    decision: "draft",
    banked: false,
    verification: {
      status,
      checked,
      checks: [],
      crossCheck: null,
      regenerated: false,
      regenerationFailed: false,
    },
    ...over,
  }) as ReviewQuestion;

describe("filterCounts / matchesFilter", () => {
  const questions = [
    q("terverifikasi"),
    q("dicek_silang", { decision: "approved" }),
    q("belum_dapat_diverifikasi"),
    q("ketidaksesuaian"),
    q("ketidaksesuaian", { decision: "rejected" }),
    q("terverifikasi", { decision: "approved", banked: true }),
  ];

  it("counts all, the undecided exceptions and the undecided", () => {
    expect(filterCounts(questions, "finished")).toEqual({
      all: 6,
      needsReview: 2,
      undecided: 3,
    });
  });

  it("does not count a question still being checked as one that needs review", () => {
    expect(filterCounts([q("belum_dapat_diverifikasi", {}, false)], "running")).toEqual({
      all: 1,
      needsReview: 0,
      undecided: 1,
    });
  });

  it("matches the same questions it counts", () => {
    expect(questions.filter((x) => matchesFilter(x, "needsReview", "finished"))).toEqual([
      questions[2],
      questions[3],
    ]);
    expect(questions.filter((x) => matchesFilter(x, "all", "finished"))).toHaveLength(6);
  });
});

describe("ReviewFilters", () => {
  it("shows three chips with their counts and marks the chosen one", () => {
    const onChange = vi.fn();
    renderWithIntl(
      <ReviewFilters
        value="all"
        counts={{ all: 12, needsReview: 2, undecided: 7 }}
        onChange={onChange}
      />,
    );
    const group = screen.getByRole("group", { name: "Saring soal" });
    const chips = Array.from(group.querySelectorAll("button"));
    expect(chips.map((chip) => chip.textContent)).toEqual([
      "Semua 12",
      "Perlu ditinjau 2",
      "Belum diputuskan 7",
    ]);
    expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(chips.every((chip) => chip.className.includes("min-h-11"))).toBe(true);
    fireEvent.click(chips[1]);
    expect(onChange).toHaveBeenCalledWith("needsReview");
  });
});
