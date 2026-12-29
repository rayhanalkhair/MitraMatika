// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { CheckedNote } from "./CheckedNote";

afterEach(cleanup);

describe("CheckedNote", () => {
  it("is a status message that takes focus when it appears, so the result of a check is announced", () => {
    render(<CheckedNote>Masih menunggu persetujuan.</CheckedNote>);
    const note = screen.getByRole("status");
    expect(note.textContent).toBe("Masih menunggu persetujuan.");
    expect(note.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(note);
  });

  it("keeps a visible focus style (it is a focus target, not a tab stop)", () => {
    render(<CheckedNote>x</CheckedNote>);
    const classes = screen.getByRole("status").className;
    expect(classes).toContain("focus-visible:ring");
  });
});
