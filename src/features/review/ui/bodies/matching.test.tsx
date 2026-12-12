// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { MatchingColumns } from "./matching";

afterEach(cleanup);

const question = {
  premises: [
    { textMd: "Enam sisi persegi", response: "B" },
    { textMd: "Sisi alas segitiga", response: "C" },
    { textMd: "Alas lingkaran", response: "A" },
  ],
  responses: ["tabung", "kubus", "prisma", "limas"],
};

const items = (name: string) =>
  within(screen.getByRole("list", { name }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("MatchingColumns", () => {
  it("lists numbered premises beside lettered responses", () => {
    renderWithIntl(<MatchingColumns question={question} />);
    expect(items("Pernyataan")).toEqual([
      "1.Enam sisi persegi",
      "2.Sisi alas segitiga",
      "3.Alas lingkaran",
    ]);
    expect(items("Pilihan")).toEqual(["A.tabung", "B.kubus", "C.prisma", "D.limas"]);
  });

  it("says what to do and never shows the pairs", () => {
    const { container } = renderWithIntl(<MatchingColumns question={question} />);
    expect(
      screen.getByText("Jodohkan setiap pernyataan dengan satu pilihan."),
    ).toBeTruthy();
    expect(container.textContent).not.toContain("(1)");
  });
});
