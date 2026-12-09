import { expect, test } from "@playwright/test";
import { T, expectNoAxeViolations, fillDailyUsage, resetScenario } from "./helpers";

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
    await expect(page.getByText("Sisa hari ini: 0 dari 30 soal")).toBeVisible();
    await expect(
      page.getByRole("alert").filter({ hasText: "Batas harian sudah terpakai." }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: T.submit, exact: true }),
    ).toBeDisabled();
    await expectNoAxeViolations(page, "/generate with nothing left today");
  });
});
