import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { signedInState } from "./auth";
import {
  T,
  expectNoAxeViolations,
  pickTopic,
  questionCards,
  resetScenario,
  sendRequest,
  setScenario,
  toQuestions,
  toSummary,
  waitForReviewReady,
  withViewport,
  GENERATION_WAIT,
} from "./helpers";

test.describe("Buat Soal topic picker", () => {
  test("renders the heading and the grade selector with all three grades", async ({
    page,
  }) => {
    await page.goto("/generate");
    await expect(page.locator("h1")).toHaveText("Buat Soal");
    await expect(page.getByRole("group", { name: "Kelas" })).toBeVisible();
    await expect(page.getByRole("radio", { name: /Kelas 8/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Kelas 7/ })).toBeEnabled();
    await expect(page.getByRole("radio", { name: /Kelas 9/ })).toBeEnabled();
  });

  // Locally the dev server reads .env.local, so the list may load; otherwise the unavailable
  // message shows. Either is acceptable here.
  test("shows either the topic list or the unavailable message", async ({ page }) => {
    await page.goto("/generate");
    const list = page.getByRole("searchbox", { name: "Cari topik" });
    const notice = page.getByText(/Daftar topik belum/);
    await expect(list.or(notice).first()).toBeVisible();
  });

  test("has no horizontal scroll on phone widths", async ({ browser }) => {
    for (const width of [360, 375, 412]) {
      const context = await browser.newContext({
        storageState: signedInState(),
        viewport: { width, height: 800 },
        baseURL: "http://localhost:3000",
      });
      const page = await context.newPage();
      await page.goto("/generate");
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, `width=${String(width)}`).toBeLessThanOrEqual(clientWidth + 1);
      await context.close();
    }
  });

  test("cuts off no step name at 320 px, in either language", async ({ browser }) => {
    for (const locale of ["id", "en"] as const) {
      const viewport = { width: 320, height: 720 };
      await withViewport(browser, { viewport, locale }, async (page) => {
        await page.goto("/generate");
        const steps = page.getByRole("list", { name: /^(Langkah|Steps)$/ });
        await expect(steps).toBeVisible();
        const cut = await steps
          .locator("li span:last-child:not(:has(span))")
          .evaluateAll((labels) =>
            labels
              .filter((label) => label.scrollWidth > label.clientWidth)
              .map((label) => label.textContent),
          );
        expect(cut, locale).toEqual([]);
      });
    }
  });

  test("breaks no Elemen name inside a word on a phone", async ({ browser }) => {
    for (const width of [320, 360, 390]) {
      const viewport = { width, height: 800 };
      await withViewport(browser, { viewport }, async (page) => {
        // Kelas 9 has the Pengukuran element.
        await page.goto("/generate?grade=9");
        const elements = page.getByRole("group", { name: "Elemen" });
        if (!(await elements.isVisible()))
          test.skip(true, "catalogue not available in this environment");
        // A chosen card has a check mark, which leaves its name less room.
        const card = elements.getByRole("button", { name: /Pengukuran/ });
        await expect(async () => {
          await card.click();
          await expect(card).toHaveAttribute("aria-pressed", "true", { timeout: 1_000 });
        }).toPass();
        const lines = await card
          .getByText("Pengukuran", { exact: true })
          .evaluate(
            (name) =>
              name.getClientRects()[0].height /
              Number.parseFloat(getComputedStyle(name).lineHeight),
          );
        expect(Math.round(lines), `width=${String(width)}`).toBe(1);
      });
    }
  });

  test("axe WCAG 2.2 AA scan is clean", async ({ page }) => {
    await page.goto("/generate");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
  });

  test("shows the generation form controls when the catalogue is available", async ({
    page,
  }) => {
    await page.goto(`/generate?grade=${String(T.topicGrade)}`);
    const search = page.getByRole("searchbox", { name: "Cari topik" });
    if (!(await search.isVisible()))
      test.skip(true, "catalogue not available in this environment");
    // The Elemen first: its topics only show once it is chosen.
    await expect(page.getByRole("radio", { name: T.topicTitle })).toHaveCount(0);
    await pickTopic(page);
    await toQuestions(page);
    await expect(page.getByRole("group", { name: "Jumlah soal" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Tingkat kesulitan" })).toBeVisible();
    await expect(page.getByText("Total 5 soal")).toBeVisible();
    await expect(page.getByText(/^Sisa hari ini: \d+ dari 30 soal$/)).toBeVisible();
    await expect(page.getByRole("radio", { name: "Sedang" })).toBeChecked();
    await expect(page.getByRole("group", { name: "Tingkat berpikir" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Campuran" })).toBeChecked();
    // The summary beside the steps says the same; this is the line under the choices.
    await expect(
      page.locator("p", { hasText: /^1 LOTS, 2 MOTS, 2 HOTS$/ }),
    ).toBeVisible();
    // The style sits under "Opsi lain"; the opened section is scanned too.
    await page.getByText("Opsi lain").click();
    await expect(page.getByRole("radio", { name: "Kontekstual" })).toBeChecked();
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(results.violations).toEqual([]);
    await toSummary(page);
    await expect(page.getByRole("button", { name: T.submit })).toBeVisible();
    await expectNoAxeViolations(page, "/generate summary step");
  });

  test("shows the not-found page for an unknown or malformed request id", async ({
    page,
  }) => {
    for (const id of ["not-a-uuid", "6f1b1d0e-3c52-4a0b-9d34-2f6a3b1c7e55"]) {
      await page.goto(`/generate/${id}`);
      await expect(
        page.getByRole("heading", { name: "Halaman tidak ditemukan" }),
      ).toBeVisible();
    }
  });
});

// A whole ulangan: 20 questions are written as four batches of 5, each checked as it is written.
// The fake AI answers every batch at once, so the review of batch 1 starting before batch 4 is
// covered by the unit tests of the list, not raced here.
test.describe("20 questions in one request", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ request }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
  });
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("a 20-question request finishes as 4 batches and all 20 can be reviewed", async ({
    page,
  }) => {
    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    const more = page.getByRole("button", { name: "Tambah Pilihan ganda", exact: true });
    for (let i = 0; i < 15; i += 1) await more.click();
    await expect(page.getByText("Total 20 soal")).toBeVisible();
    await expect(more).toBeDisabled();
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: GENERATION_WAIT });

    await waitForReviewReady(page, 20);
    await expect(questionCards(page)).toHaveCount(20);
    await expect(page.getByText("Menampilkan 20 dari 20 soal")).toHaveCount(0);

    // A decision on a question of the first batch.
    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    await first.getByRole("button", { name: "Setujui", exact: true }).click();
    await expect(first.getByText("Disetujui", { exact: true })).toBeVisible();
    await expectNoAxeViolations(page, "a 20-question request");
  });
});
