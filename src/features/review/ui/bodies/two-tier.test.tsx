// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { TwoTierMistakes, TwoTierOptions } from "./two-tier";

afterEach(cleanup);

const options = (texts: string[], note?: string) =>
  texts.map((textMd, i) => ({
    label: (["A", "B", "C", "D"] as const)[i],
    textMd,
    ...(note && i === 0 ? { mistakeMd: note } : {}),
  }));

const question = {
  options: options(["1", "2", "3", "4"], "Kurang satu."),
  correctLabel: "B" as const,
  reason: {
    options: options(["Satu.", "Dua.", "Tiga.", "Empat."], "Salah operasi."),
    correctLabel: "C" as const,
  },
};

describe("two-tier body", () => {
  it("shows two labelled groups, each with its own key", () => {
    renderWithIntl(<TwoTierOptions question={question} />);
    const answers = screen.getByRole("list", { name: "Jawaban" });
    const reasons = screen.getByRole("list", { name: "Alasan" });
    expect(within(answers).getAllByRole("listitem")).toHaveLength(4);
    expect(within(reasons).getAllByRole("listitem")).toHaveLength(4);
    expect(screen.getAllByText("Kunci jawaban")).toHaveLength(2);
  });

  it("hides both keys until asked", () => {
    renderWithIntl(<TwoTierOptions question={question} showKey={false} />);
    expect(screen.queryByText("Kunci jawaban")).toBeNull();
  });

  it("lists the mistakes of both tiers", () => {
    renderWithIntl(<TwoTierMistakes question={question} inline />);
    expect(screen.getByText("Kurang satu.")).toBeTruthy();
    expect(screen.getByText("Salah operasi.")).toBeTruthy();
  });
});
