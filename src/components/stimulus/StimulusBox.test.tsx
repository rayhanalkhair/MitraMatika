// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StimulusBody } from "./StimulusBox";

afterEach(cleanup);

describe("StimulusBody", () => {
  it("draws a Markdown table saved in the text as a table", () => {
    const { container } = render(
      <StimulusBody
        bodyMd={[
          "Data siswa:",
          "| Siswa | Jumlah buah |",
          "|---|---|",
          "| 1 | 2 |",
          "| 2 | 3 |",
          "Selesai.",
        ].join("\n")}
        figure={null}
      />,
    );
    // The table describes itself for screen readers with pipes; the raw rows are gone.
    expect(container.textContent).not.toContain("|---|");
    expect(container.textContent).not.toContain("| 1 | 2 |");
    expect(screen.getByRole("table")).toBeTruthy();
    expect(container.textContent).toContain("Jumlah buah");
    expect(container.textContent).toContain("Selesai.");
  });

  it("leaves plain text as it is", () => {
    const { container } = render(<StimulusBody bodyMd="Tarif parkir di pasar." />);
    expect(container.textContent).toBe("Tarif parkir di pasar.");
    expect(screen.queryByRole("table")).toBeNull();
  });
});
