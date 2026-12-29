// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { AiStatusLine } from "./AiStatusLine";

afterEach(cleanup);

describe("AiStatusLine", () => {
  it("says a request waits for the AI quota", () => {
    renderWithIntl(<AiStatusLine notice={{ kind: "waiting" }} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Menunggu kuota AI");
    expect(status.querySelector("svg")).not.toBeNull();
    expect(status.className).toContain("break-words");
  });

  it("gives what is left of today's questions", () => {
    renderWithIntl(<AiStatusLine notice={{ kind: "low", remaining: 4, limit: 30 }} />);
    expect(screen.getByRole("status").textContent).toBe("Sisa hari ini: 4 dari 30 soal");
  });
});
