// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { McMistakes, McOptions } from "./mc";

afterEach(cleanup);

const question = {
  options: [
    { label: "A" as const, textMd: "3" },
    { label: "B" as const, textMd: "4" },
    { label: "C" as const, textMd: "5" },
    { label: "D" as const, textMd: "6" },
  ],
  correctLabel: "B" as const,
};

describe("McMistakes", () => {
  const withNotes = {
    ...question,
    options: question.options.map((option) =>
      option.label === "B" ? option : { ...option, mistakeMd: `Salah ${option.label}.` },
    ),
  };

  it("folds the mistake behind each wrong option into one disclosure", () => {
    const { container } = renderWithIntl(<McMistakes question={withNotes} />);
    expect(container.querySelector("details")?.open).toBe(false);
    expect(screen.getByText("Kesalahan di balik pilihan lain")).toBeTruthy();
    expect(
      Array.from(container.querySelectorAll("li"), (item) => item.textContent),
    ).toEqual(["A.Salah A.", "C.Salah C.", "D.Salah D."]);
  });

  it("shows nothing for a question written before mistake notes", () => {
    const { container } = renderWithIntl(<McMistakes question={question} />);
    expect(container.innerHTML).toBe("");
  });

  it("never lists a note on the key", () => {
    const keyed = {
      ...question,
      options: question.options.map((option) => ({ ...option, mistakeMd: "x" })),
    };
    const { container } = renderWithIntl(<McMistakes question={keyed} />);
    expect(container.querySelectorAll("li")).toHaveLength(3);
  });
});

describe("McOptions", () => {
  it.each([false, true])(
    "lists the four options and marks only the key (compact: %s)",
    (compact) => {
      renderWithIntl(<McOptions question={question} compact={compact} />);
      const list = screen.getByRole("list", { name: "Pilihan jawaban" });
      const items = screen.getAllByRole("listitem");
      expect(list.children).toHaveLength(4);
      expect(items.map((item) => item.textContent)).toEqual([
        "A.3",
        "B.4Kunci jawaban",
        "C.5",
        "D.6",
      ]);
    },
  );
});
