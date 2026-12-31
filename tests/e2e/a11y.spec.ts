import { expect, test, type Locator } from "@playwright/test";
import { signedInState } from "./auth";
import {
  DESKTOP,
  NAVIGATION_TIMEOUT,
  PHONE,
  createRequest,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  pickTopic,
  toQuestions,
  toSummary,
  questionCards,
  resetScenario,
  saveButton,
  setScenario,
  waitForReviewReady,
  withViewport,
} from "./helpers";

// Clicks `submit` until `refusal` shows. A click before React hydrates does not run the form's
// client validation, so the click is repeated until it does (the form then shows the refusal).
async function submitUntil(submit: Locator, refusal: () => Promise<void>) {
  await expect(async () => {
    await submit.click();
    await refusal();
  }).toPass({ timeout: NAVIGATION_TIMEOUT, intervals: [500, 1_000, 2_000] });
}

test.describe("accessibility after a failed submit", () => {
  test("axe is clean on /generate after a submit without a topic", async ({ page }) => {
    await page.goto("/generate");
    const form = page.getByRole("main");
    await submitUntil(form.getByRole("button", { name: "Lanjut ke Soal" }), () =>
      expect(form.getByText("Pilih satu topik terlebih dahulu.").first()).toBeVisible({
        timeout: 2_000,
      }),
    );
    await expectNoAxeViolations(page, "/generate after a failed submit");
  });

  test("axe is clean on the templates card in Settings after a submit without a name", async ({
    page,
  }) => {
    await page.goto("/settings?tab=templates");
    const card = page.getByRole("region", { name: "Templat dokumen" });
    await expect(card).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    const form = page.getByRole("dialog", { name: "Templat baru" });
    await submitUntil(card.getByRole("button", { name: "Buat templat" }), () =>
      expect(form).toBeVisible({ timeout: 2_000 }),
    );
    await submitUntil(form.getByRole("button", { name: "Simpan templat" }), () =>
      expect(form.getByLabel("Nama templat", { exact: true })).toHaveAttribute(
        "aria-invalid",
        "true",
        { timeout: 2_000 },
      ),
    );
    await expectNoAxeViolations(page, "/settings templates card after a failed submit");
  });
});

test.describe("accessibility of the Buat Soal steps", () => {
  for (const viewport of [PHONE, DESKTOP]) {
    test(`axe is clean on each step at ${String(viewport.width)} px`, async ({
      browser,
    }) => {
      await withViewport(browser, { viewport }, async (page) => {
        const check = async (label: string) => {
          await expectNoAxeViolations(page, label);
          await expectNoHorizontalScroll(page, label);
        };
        await page.goto("/generate");
        await pickTopic(page);
        await check("the topic step");
        await toQuestions(page);
        await check("the questions step");
        await page.getByRole("button", { name: "Tambah jenis soal" }).click();
        await expect(page.getByRole("menu")).toBeVisible();
        await expectNoAxeViolations(page, "the question kinds menu", "[role=menu]");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
        await toSummary(page);
        await check("the summary step");
      });
    });
  }
});

test.describe("accessibility of the sidebar states", () => {
  for (const state of ["full", "icons", "hidden"]) {
    test(`axe is clean with the sidebar ${state}`, async ({ browser }) => {
      await withViewport(browser, { viewport: DESKTOP }, async (page) => {
        await page
          .context()
          .addCookies([
            { name: "mm_sidebar", value: state, url: "http://localhost:3000" },
          ]);
        await page.goto("/home");
        await expect(page.locator("h1")).toBeVisible();
        await expectNoAxeViolations(page, `/home with the sidebar ${state}`);
        await expect(async () => {
          await page.getByRole("button", { name: /^Akun / }).click();
          await expect(page.getByRole("menu")).toBeVisible({ timeout: 2_000 });
        }).toPass();
        await expectNoAxeViolations(page, "the account menu", "[role=menu]");
      });
    });
  }
});

test.describe("accessibility with real data", () => {
  test.describe.configure({ mode: "serial" });

  // Set by the first test; the later ones (skipped if it fails) open the same populated page.
  let requestPath = "";

  test("axe is clean on Beranda, Buat Soal, a populated request page and Bank Soal; no horizontal scroll on the request page", async ({
    page,
    request,
    browser,
  }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
    const requestId = await createRequest(page);
    await waitForReviewReady(page, 5);
    requestPath = `/generate/${requestId}`;

    // The populated request page (the page is still on it).
    await expectNoAxeViolations(page, requestPath);

    for (const path of [
      "/home",
      "/generate",
      "/question-bank",
      "/question-bank?grade=8&q=zzzzzzzz",
    ]) {
      await page.goto(path);
      await expect(page.locator("h1")).toBeVisible();
      await expectNoAxeViolations(page, path);
    }

    for (const width of [360, 375, 412]) {
      const context = await browser.newContext({
        storageState: signedInState(),
        viewport: { width, height: 800 },
        baseURL: "http://localhost:3000",
      });
      const narrow = await context.newPage();
      await narrow.goto(requestPath);
      await waitForReviewReady(narrow, 5);
      const { scrollWidth, clientWidth } = await narrow.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth, `width=${String(width)}`).toBeLessThanOrEqual(clientWidth + 1);
      // No box around a formula is cut or scrolls up and down.
      const tall = await narrow.locator("main .katex").evaluateAll((formulas) =>
        formulas.flatMap((formula) => {
          const found: string[] = [];
          for (let el = formula.parentElement; el; el = el.parentElement) {
            if (el.tagName === "MAIN") break;
            const scrolls = getComputedStyle(el).overflowY !== "visible";
            if (scrolls && el.scrollHeight > el.clientHeight + 1)
              found.push(el.className);
          }
          return found;
        }),
      );
      expect(tall, `width=${String(width)}`).toEqual([]);
      await context.close();
    }
  });

  test("axe finds no violations on the review page at 1280 px and 390 px", async ({
    browser,
  }) => {
    for (const viewport of [DESKTOP, PHONE]) {
      await withViewport(browser, { viewport }, async (page) => {
        await page.goto(requestPath);
        await waitForReviewReady(page, 5);
        await expectNoAxeViolations(
          page,
          `${requestPath} at ${String(viewport.width)} px`,
        );
      });
    }
  });

  test("no horizontal scroll at 390 px on the review page", async ({ browser }) => {
    await withViewport(browser, { viewport: PHONE }, async (page) => {
      await page.goto(requestPath);
      await waitForReviewReady(page, 5);
      await expectNoHorizontalScroll(page, requestPath);
    });
  });

  test("review page: the save bar does not intersect the last question card at 390 px", async ({
    browser,
  }) => {
    await withViewport(browser, { viewport: PHONE }, async (page) => {
      await page.goto(requestPath);
      await waitForReviewReady(page, 5);

      // The save bar is the sticky box around the save button; the bottom nav is fixed to the
      // viewport, so everything is measured in viewport coordinates after scrolling to the end.
      const saveBar = page.locator("div.sticky").filter({ has: saveButton(page) });
      const bottomNav = page.getByRole("navigation", { name: "Menu bawah" });
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await expect(saveBar).toBeInViewport();

      const bar = await saveBar.boundingBox();
      const card = await questionCards(page).last().boundingBox();
      const nav = await bottomNav.boundingBox();
      expect(bar, "save bar has no bounding box").not.toBeNull();
      expect(card, "last question card has no bounding box").not.toBeNull();
      expect(nav, "bottom nav has no bounding box").not.toBeNull();
      if (!bar || !card || !nav) return;

      // The bar sits below the last card (no vertical overlap) and above the fixed bottom nav.
      expect(bar.y, "save bar starts below the last card").toBeGreaterThanOrEqual(
        card.y + card.height - 0.5,
      );
      expect(
        bar.y + bar.height,
        "save bar ends above the bottom nav",
      ).toBeLessThanOrEqual(nav.y + 0.5);
      // And the last card is not hidden under the bottom nav either.
      expect(card.y + card.height).toBeLessThanOrEqual(nav.y + 0.5);
    });
  });
});
