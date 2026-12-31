// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithIntl } from "@/test/intl";
import { CreateQuestionMenu } from "./CreateQuestionMenu";

afterEach(cleanup);

describe("CreateQuestionMenu", () => {
  it("offers writing with AI or by hand", async () => {
    const user = userEvent.setup();
    renderWithIntl(<CreateQuestionMenu />);
    await user.click(screen.getByRole("button", { name: "Buat soal" }));
    const ai = await screen.findByRole("menuitem", { name: "Dengan AI" });
    expect(ai.getAttribute("href")).toBe("/generate");
    expect(
      screen.getByRole("menuitem", { name: "Tulis sendiri" }).getAttribute("href"),
    ).toBe("/question-bank/new");
  });
});
