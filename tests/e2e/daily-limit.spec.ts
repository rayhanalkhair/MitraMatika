import { expect, test } from "@playwright/test";
import {
  T,
  expectNoAxeViolations,
  fillDailyUsage,
  pickTopic,
  resetScenario,
  toQuestions,
} from "./helpers";

test.describe("daily question limit", () => {
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  // The count step knows the remainder of the day: with nothing left it says so and the submit is
  // off, so the server's refusal (covered by the action's unit tests) is not reached from the form.
  test("a teacher past 30 questions is told nothing is left and cannot submit", async ({
    page,
    request,
  }) => {
    await resetScenario(request);
    await fillDailyUsage(request);

    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    await expect(page.getByText("Sisa hari ini: 0 dari 30 soal")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Batas harian sudah terpakai." }),
    ).toBeVisible();
    // The summary, and so the request, cannot be reached.
    await expect(
      page.getByRole("button", { name: "Lanjut ke Ringkasan", exact: true }),
    ).toBeDisabled();
    await expect(page.getByRole("button", { name: T.submit, exact: true })).toHaveCount(
      0,
    );
    await expectNoAxeViolations(page, "/generate with nothing left today");
  });
});
