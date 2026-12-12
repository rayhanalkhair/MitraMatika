// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { EssayBlank, EssayKeyPoints } from "./essay";

afterEach(cleanup);

describe("uraian body", () => {
  it("says what the student writes", () => {
    renderWithIntl(<EssayBlank />);
    expect(screen.getByText("Tulis jawaban beserta caranya.")).toBeTruthy();
  });

  it("lists the key points under their heading", () => {
    renderWithIntl(
      <EssayKeyPoints question={{ keyPoints: ["Menulis rumus.", "Menghitung akar."] }} />,
    );
    expect(screen.getByText("Poin penilaian")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });
});
