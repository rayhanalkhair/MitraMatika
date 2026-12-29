// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithIntl } from "@/test/intl";
import { FirstRun } from "./FirstRun";

afterEach(cleanup);

describe("FirstRun", () => {
  it("fills the width of the page", () => {
    renderWithIntl(<FirstRun />);
    expect(screen.getByRole("region").className).not.toContain("max-w-");
  });
});
