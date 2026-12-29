// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FIGURE_SAMPLES } from "@/features/figures/samples";
import { figureSchema } from "@/features/figures/spec";
import { FigureView } from "./FigureView";

const spec = (input: unknown) => figureSchema.parse(input);

afterEach(cleanup);

describe("FigureView", () => {
  it.each(Object.entries(FIGURE_SAMPLES))("shows the %s", (_name, sample) => {
    const { container } = render(<FigureView figure={spec(sample)} />);
    expect(container.querySelector("svg, table")).not.toBeNull();
  });

  it("names the drawing by what it shows", () => {
    render(<FigureView figure={spec(FIGURE_SAMPLES.triangle)} />);
    expect(
      screen.getByRole("img", {
        name: "Segitiga ABC, siku-siku di B, AB = 6 cm, BC = 8 cm, CA = x.",
      }),
    ).toBeTruthy();
  });

  it("writes text from the spec as text, never as markup", () => {
    const hostile = "<img src=x onerror=1>";
    const { container } = render(
      <FigureView
        figure={spec({
          kind: "circle",
          radius: { label: hostile },
          center: "<b>",
        })}
      />,
    );
    expect(container.querySelector("img, b, script, foreignObject")).toBeNull();
    expect(
      [...container.querySelectorAll("text")].map((node) => node.textContent),
    ).toEqual(expect.arrayContaining([hostile, "<b>"]));
  });

  it("shows a table as a table", () => {
    render(<FigureView figure={spec(FIGURE_SAMPLES.table)} />);
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Nilai" })).toBeTruthy();
    expect(screen.getByRole("cell", { name: "9" })).toBeTruthy();
  });
});
