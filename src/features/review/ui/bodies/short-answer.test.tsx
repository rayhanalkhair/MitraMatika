// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { ShortAnswerAccepted, ShortAnswerBlank } from "./short-answer";

afterEach(cleanup);

describe("ShortAnswerBlank", () => {
  it("shows an empty answer line with the unit, and nothing of the key", () => {
    const { container } = renderWithIntl(
      <ShortAnswerBlank question={{ hitungan: false, unit: "cm" }} />,
    );
    expect(container.textContent).toBe("Jawaban:cm");
    expect(screen.queryByText("Tulis cara pengerjaannya.")).toBeNull();
  });

  it("asks for the working on hitungan", () => {
    renderWithIntl(<ShortAnswerBlank question={{ hitungan: true, unit: null }} />);
    expect(screen.getByText("Tulis cara pengerjaannya.")).toBeTruthy();
  });
});

describe("ShortAnswerAccepted", () => {
  it("lists the other accepted forms", () => {
    const { container } = renderWithIntl(
      <ShortAnswerAccepted question={{ accepted: ["0,5", "50%"] }} />,
    );
    expect(screen.getByText("Juga diterima")).toBeTruthy();
    expect(
      Array.from(container.querySelectorAll("li"), (item) => item.textContent),
    ).toEqual(["0,5", "50%"]);
  });

  it("shows nothing when there is only one form", () => {
    const { container } = renderWithIntl(
      <ShortAnswerAccepted question={{ accepted: [] }} />,
    );
    expect(container.innerHTML).toBe("");
  });
});
