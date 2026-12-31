import { expect, test, type Page } from "@playwright/test";
import {
  DESKTOP,
  GENERATION_WAIT,
  NAVIGATION_TIMEOUT,
  PHONE,
  chooseOption,
  createRequest,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  fillDailyUsage,
  pickTopic,
  resetScenario,
  saveButton,
  sendRequest,
  setScenario,
  waitForReviewReady,
  withViewport,
} from "./helpers";

// One question travels through the whole file: it is generated, approved and banked in the first
// test, then edited, filtered, restored, regenerated and trashed. The tests share it, so they run
// in order. The file is a generation spec (playwright.config.ts): it uses the fake user's one
// request slot and the scripted AI, and the daily budget is reset after every test.
const TOKEN = `jejak${String(Date.now())}`;
const UUID_PATH = /\/question-bank\/[0-9a-f-]{36}$/;

let questionPath = "";

// The card's link in the bank list.
function bankLink(page: Page) {
  return page.locator(`a[href="${questionPath}"]`);
}

// The facets sit in a panel under the search line (a sheet on a phone), opened by "Filter".
async function openFilters(page: Page) {
  const toggle = page.getByRole("button", { name: /^Filter/ });
  // A click before React hydrates does nothing, so repeat it until the panel shows.
  await expect(async () => {
    if ((await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
    await expect(page.getByLabel("Kelas", { exact: true })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: NAVIGATION_TIMEOUT });
}

async function search(page: Page, words: string) {
  const box = page.getByRole("searchbox", { name: "Cari soal" });
  await box.fill(words);
  await box.press("Enter");
}

async function applyFilters(
  page: Page,
  filters: { grade?: string; difficulty?: string },
) {
  await openFilters(page);
  if (filters.grade) await chooseOption(page, "Kelas", filters.grade);
  if (filters.difficulty) {
    await chooseOption(page, "Tingkat kesulitan", filters.difficulty);
  }
  await page.getByRole("button", { name: "Terapkan", exact: true }).click();
}

async function openRegenerateForm(page: Page) {
  await page.getByRole("button", { name: "Buat ulang", exact: true }).click();
  await expect(page.getByRole("form", { name: "Buat ulang soal ini" })).toBeVisible();
}

test.describe("question bank, editing and trash", () => {
  test.describe.configure({ mode: "serial" });

  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("a banked question is the starting point", async ({ page, request }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
    await createRequest(page);
    await waitForReviewReady(page, 5);

    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    await first.getByRole("button", { name: "Setujui", exact: true }).click();
    await expect(first.getByText("Disetujui", { exact: true })).toBeVisible();
    await saveButton(page).click();
    await expect(page.getByText("1 soal tersimpan", { exact: true })).toBeVisible();

    // Newest first: the question just banked is the first card.
    await page.goto("/question-bank");
    const href = await page
      .locator('a[href^="/question-bank/"]')
      .first()
      .getAttribute("href");
    expect(href).toMatch(UUID_PATH);
    questionPath = href ?? "";
  });

  test("edit and save: the history shows version 2", async ({ page }) => {
    await page.goto(`${questionPath}/edit`);
    await expect(page.getByRole("heading", { level: 1, name: "Ubah soal" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    // The explanation only: the stem, key and answer stay, so the checks and the bank place hold.
    await page
      .getByLabel("Pembahasan", { exact: true })
      .fill(`Jumlahkan kedua bilangan. ${TOKEN}`);
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await expect(page).toHaveURL(UUID_PATH, { timeout: NAVIGATION_TIMEOUT });

    await page.goto(`${questionPath}/history`);
    const versions = page.getByRole("list", { name: "Daftar versi" });
    await expect(versions.getByRole("link", { name: /Versi 2/ })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(versions.getByRole("link", { name: /Versi 1(?!\d)/ })).toBeVisible();
    await expect(versions.getByText("Versi saat ini")).toBeVisible();
  });

  test("filter by grade and difficulty, search, open the detail", async ({ page }) => {
    await page.goto("/question-bank");
    await expect(page.getByRole("heading", { level: 1, name: "Bank Soal" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });

    // Search: the token only exists in the edited explanation of our question.
    await search(page, TOKEN);
    await expect(page).toHaveURL(new RegExp(`q=${TOKEN}`));
    await expect(page.locator('a[href^="/question-bank/"]')).toHaveCount(1);
    await expect(bankLink(page)).toBeVisible();

    // Grade and difficulty that the question has: still listed.
    await applyFilters(page, { grade: "Kelas 9", difficulty: "Sedang" });
    await expect(page).toHaveURL(/grade=9/);
    await expect(page).toHaveURL(/difficulty=sedang/);
    // The dropdowns that were left alone are not in the address.
    expect(page.url()).not.toMatch(/[?&](topicId|elementId|type|level|status)=/);
    await expect(bankLink(page)).toBeVisible();
    // The panel is closed again, so the control is read while hidden.
    await expect(page.locator("#bank-grade")).toHaveText("Kelas 9");

    // Another difficulty: nothing matches, with a way back.
    await applyFilters(page, { difficulty: "Sulit" });
    await expect(page).toHaveURL(/difficulty=sulit/);
    await expect(
      page.getByText("Tidak ada soal yang cocok", { exact: true }),
    ).toBeVisible();
    await expect(bankLink(page)).toHaveCount(0);
    await page.getByRole("link", { name: "Atur ulang filter" }).click();
    await expect(page).toHaveURL(/\/question-bank$/);

    // Open the detail from the list.
    await search(page, TOKEN);
    await bankLink(page).click();
    await expect(page).toHaveURL(UUID_PATH, { timeout: NAVIGATION_TIMEOUT });
    await expect(
      page.getByRole("heading", { level: 1, name: "Detail soal" }),
    ).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByText(TOKEN)).toBeVisible();
  });

  test("on a phone and a desktop the dropdowns open in view and filter", async ({
    browser,
  }) => {
    for (const viewport of [PHONE, DESKTOP]) {
      await withViewport(browser, { viewport }, async (page) => {
        await page.goto("/question-bank");
        await openFilters(page);
        const list = page.getByRole("listbox");

        for (const label of ["Jenis soal", "Topik"]) {
          await page.getByRole("combobox", { name: label, exact: true }).click();
          await expect(list).toBeVisible();
          await expect(list).toBeInViewport({ ratio: 1 });
          // A short list shows whole: no option is cut off by the list's own scrolling.
          await expect(list.getByRole("option").last()).toBeInViewport({ ratio: 1 });
          await expectNoHorizontalScroll(
            page,
            `${label} open at ${String(viewport.width)}`,
          );
          await expectNoAxeViolations(
            page,
            `${label} open at ${String(viewport.width)}`,
            "[role=listbox], [aria-label='Cari pilihan']",
          );
          await page.keyboard.press("Escape");
          await expect(list).toBeHidden();
        }

        await chooseOption(page, "Jenis soal", "Pilihan ganda");
        await page.getByRole("button", { name: "Terapkan", exact: true }).click();
        await expect(page).toHaveURL(/type=multiple_choice/);
        await expect(bankLink(page)).toBeVisible();
      });
    }
  });

  test("the list view is a table, kept for the next visit", async ({ page }) => {
    await page.goto("/question-bank");
    const table = page.getByRole("table", { name: "Bank Soal" });
    await expect(async () => {
      await page.getByRole("button", { name: "Daftar", exact: true }).click();
      await expect(table).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
    await expect(table.locator(`a[href="${questionPath}"]`)).toBeVisible();
    await page.reload();
    await expect(table).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the bank as a table");
    await expectNoHorizontalScroll(page, "the bank as a table");
    await page.getByRole("button", { name: "Kartu", exact: true }).click();
    await expect(table).toHaveCount(0);
  });

  test("restore version 1 from the history", async ({ page }) => {
    await page.goto(`${questionPath}/history`);
    const versions = page.getByRole("list", { name: "Daftar versi" });
    await versions.getByRole("link", { name: /Versi 1(?!\d)/ }).click();
    await expect(page).toHaveURL(/version=/, { timeout: NAVIGATION_TIMEOUT });
    await page.getByRole("button", { name: "Pulihkan versi ini" }).click();
    await expect(
      page
        .getByRole("status")
        .filter({ hasText: "Versi dipulihkan sebagai versi baru." }),
    ).toBeVisible();
    // A restore adds version 3; versions 1 and 2 stay.
    await page.goto(`${questionPath}/history`);
    await expect(versions.getByRole("link", { name: /Versi 3/ })).toBeVisible();
    await expect(versions.getByRole("link", { name: /Versi 2/ })).toBeVisible();
    await expect(versions.getByRole("link", { name: /Versi 1(?!\d)/ })).toBeVisible();
  });

  test("regenerate with the fake provider, then keep the new version", async ({
    page,
  }) => {
    await page.goto(questionPath);
    await openRegenerateForm(page);
    await page.getByRole("button", { name: "Buat ulang soal", exact: true }).click();
    // The question is saved to the bank, so it asks first.
    await page.getByRole("button", { name: "Ya, buat ulang", exact: true }).click();
    // The new version is checked, then shown next to the previous one.
    await expect(page.getByRole("heading", { name: "Bandingkan versi" })).toBeVisible({
      timeout: GENERATION_WAIT,
    });
    await page.getByRole("button", { name: "Pakai versi baru" }).click();
    await expect(page.getByRole("heading", { name: "Bandingkan versi" })).toHaveCount(0);

    await page.goto(`${questionPath}/history`);
    await expect(
      page.getByRole("list", { name: "Daftar versi" }).getByRole("link", {
        name: /Versi 4/,
      }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expect(page.getByText("Dibuat ulang").first()).toBeVisible();
  });

  test("regenerate counts toward the daily limit", async ({ page, request }) => {
    // The whole budget is used up (it is reset after this test), so one more question is refused.
    await fillDailyUsage(request);
    await page.goto(questionPath);
    await openRegenerateForm(page);
    await page.getByRole("button", { name: "Buat ulang soal", exact: true }).click();
    // The question is saved to the bank, so it asks first.
    await page.getByRole("button", { name: "Ya, buat ulang", exact: true }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: "Batas harian 30 soal sudah tercapai." }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  });

  test("axe is clean on the bank with filters, the editor and the history at 1280 and 390 px", async ({
    browser,
  }) => {
    const paths = [
      `/question-bank?grade=9&difficulty=sedang&q=${TOKEN}`,
      `/question-bank?grade=8&q=zzzzzzzz`,
      `${questionPath}/edit`,
      `${questionPath}/history`,
    ];
    for (const viewport of [DESKTOP, PHONE]) {
      await withViewport(browser, { viewport }, async (page) => {
        for (const path of paths) {
          const label = `${path} at ${String(viewport.width)} px`;
          await page.goto(path);
          await expect(page.locator("h1")).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
          await expectNoAxeViolations(page, label);
          if (viewport.width === PHONE.width) {
            await expectNoHorizontalScroll(page, label);
          }
        }
        if (viewport.width === PHONE.width) {
          // The filter sheet, open.
          await page.goto("/question-bank");
          await openFilters(page);
          await expectNoAxeViolations(page, "the open filter sheet at 390 px");
          await expectNoHorizontalScroll(page, "the open filter sheet at 390 px");
        }
      });
    }
  });

  test("axe is clean on the question editor after a refused save, which stays on the editor", async ({
    page,
  }) => {
    await page.goto(`${questionPath}/edit`);
    await expect(page.getByRole("heading", { level: 1, name: "Ubah soal" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    const stem = page.getByLabel("Teks soal", { exact: true });
    // Emptying the stem makes the form dirty (Save is enabled) and the client refuses it. A click
    // before React hydrates does not run the validation, so repeat it until the refusal shows.
    // Hydration also writes the saved text back into the field, and a fill that races it can leave
    // the stem cut short ("itung ..."): that is a valid edit, and Save would store it. So the click
    // waits until the stem really is empty.
    await expect(async () => {
      await stem.fill("");
      await expect(stem).toHaveValue("", { timeout: 1_000 });
      await page.getByRole("button", { name: "Simpan versi baru" }).click();
      await expect(stem).toHaveAttribute("aria-invalid", "true", { timeout: 2_000 });
    }).toPass({ timeout: NAVIGATION_TIMEOUT, intervals: [500, 1_000, 2_000] });
    await expect(
      page.getByRole("alert").filter({ hasText: "Periksa kolom yang ditandai." }),
    ).toBeVisible();
    await expectNoAxeViolations(page, "the question editor after a refused save");
    await expect(page).toHaveURL(/\/edit$/);
  });

  test("trash from the detail, then restore from /trash", async ({ page, browser }) => {
    await page.goto(questionPath);
    await page.getByRole("button", { name: /^Pindahkan ke Sampah/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Pindahkan soal ke Sampah?" }),
    ).toBeVisible();
    await dialog
      .getByRole("button", { name: "Pindahkan ke Sampah", exact: true })
      .click();
    await expect(page).toHaveURL(/\/question-bank$/, { timeout: NAVIGATION_TIMEOUT });
    await expect(bankLink(page)).toHaveCount(0);

    // The trash lists it (newest deleted first) with the days left; axe and scroll are checked
    // with the item in place.
    await page.goto("/trash");
    await expect(page.getByRole("heading", { level: 1, name: "Sampah" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    const item = page
      .getByRole("list", { name: "Soal di Sampah" })
      .getByRole("listitem")
      .first();
    await expect(
      item.getByText(/30 hari lagi sebelum dihapus untuk selamanya/),
    ).toBeVisible();
    for (const viewport of [DESKTOP, PHONE]) {
      await withViewport(browser, { viewport }, async (narrow) => {
        await narrow.goto("/trash");
        await expect(narrow.locator("h1")).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
        const label = `/trash at ${String(viewport.width)} px`;
        await expectNoAxeViolations(narrow, label);
        if (viewport.width === PHONE.width) await expectNoHorizontalScroll(narrow, label);
      });
    }

    await item.getByRole("button", { name: /^Pulihkan soal:/ }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Soal dipulihkan ke tempat asalnya." }),
    ).toBeVisible();

    await page.goto("/question-bank");
    await expect(bankLink(page)).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  });

  test("trash from a card, then delete permanently after the confirmation", async ({
    page,
  }) => {
    await page.goto("/question-bank");
    const card = page.getByRole("listitem").filter({ has: bankLink(page) });
    await card.getByRole("button", { name: /^Pindahkan ke Sampah/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Pindahkan ke Sampah", exact: true })
      .click();
    await expect(bankLink(page)).toHaveCount(0, { timeout: NAVIGATION_TIMEOUT });

    await page.goto("/trash");
    const item = page
      .getByRole("list", { name: "Soal di Sampah" })
      .getByRole("listitem")
      .first();
    await item.getByRole("button", { name: /^Hapus selamanya soal:/ }).click();

    // The confirmation says what goes; cancelling keeps the question.
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Hapus soal ini untuk selamanya?" }),
    ).toBeVisible();
    await expect(dialog.getByText(/Semua \d+ versi soal/)).toBeVisible();
    await expect(dialog.getByText("Semua hasil verifikasi setiap versi")).toBeVisible();
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toBeHidden();
    await expect(item).toBeVisible();

    await item.getByRole("button", { name: /^Hapus selamanya soal:/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Hapus selamanya", exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Soal dihapus untuk selamanya." }),
    ).toBeVisible();

    // Gone for good: the detail, the history and the editor no longer exist.
    for (const path of [
      questionPath,
      `${questionPath}/history`,
      `${questionPath}/edit`,
    ]) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
    }
  });
});

test.describe("a grade other than the default", () => {
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("a Kelas 7 topic is generated, banked and listed under Kelas 7", async ({
    page,
    request,
  }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
    // A click before React hydrates checks the radio without changing the address.
    await expect(async () => {
      await page.goto("/generate");
      await page.getByText("Kelas 7", { exact: true }).click();
      await expect(page).toHaveURL(/grade=7/, { timeout: 2_000 });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
    await pickTopic(page, "Kesebangunan", { grade: 7, title: /Kesebangunan/ });
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: GENERATION_WAIT });
    await waitForReviewReady(page, 5);

    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    await first.getByRole("button", { name: "Setujui", exact: true }).click();
    await expect(first.getByText("Disetujui", { exact: true })).toBeVisible();
    await saveButton(page).click();
    await expect(page.getByText("1 soal tersimpan", { exact: true })).toBeVisible();

    await page.goto("/question-bank");
    await applyFilters(page, { grade: "Kelas 7" });
    await expect(page).toHaveURL(/grade=7/);
    await page.locator('a[href^="/question-bank/"]').first().click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Soal tersimpan" }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    // The topic sits in a section that starts closed.
    await page.getByText("Sumber kurikulum", { exact: true }).click();
    await expect(
      page.locator("details[open]").getByText("Kesebangunan", { exact: true }),
    ).toBeVisible();
  });
});
