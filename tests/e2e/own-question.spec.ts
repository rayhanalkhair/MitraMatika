import { expect, test, type Page } from "@playwright/test";
import {
  chooseOption,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  resetScenario,
  NAVIGATION_TIMEOUT,
  T,
} from "./helpers";

// A teacher writes two questions, finds them in the bank and puts them in an assessment. Saved
// questions stay in the database across runs and device projects, so both carry a token.
const TOKEN = `tulis${String(Date.now())}`;
const TOPIC = "Sistem Persamaan Linear Dua Variabel (SPLDV)";
const TITLE = `Latihan ${TOKEN}`;
const CHOICE_STEM = `Berapa 3 + 4? (${TOKEN})`;
const SHORT_STEM = `Berapa 6 x 7? (${TOKEN})`;
const SAVED_PATH = /\/question-bank\/[0-9a-f-]{36}\?saved=1$/;

const textbox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

test.describe("writing own questions", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ request }) => {
    await resetScenario(request);
  });

  test.afterAll(async ({ request }) => {
    await resetScenario(request);
  });

  test("write a pilihan ganda and an isian singkat", async ({ page }) => {
    await page.goto("/question-bank");
    await expect(async () => {
      await page.getByRole("button", { name: "Buat soal", exact: true }).click();
      await expect(page.getByRole("menuitem", { name: "Tulis sendiri" })).toBeVisible({
        timeout: 1_000,
      });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
    await page.getByRole("menuitem", { name: "Tulis sendiri" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Tulis soal" })).toBeVisible(
      { timeout: NAVIGATION_TIMEOUT },
    );

    await chooseOption(page, "Kelas", `Kelas ${String(T.topicGrade)}`);
    await chooseOption(page, "Topik", TOPIC);
    await textbox(page, "Teks soal").fill(CHOICE_STEM);
    for (const [label, text] of [
      ["A", "5"],
      ["B", "7"],
      ["C", "9"],
      ["D", "12"],
    ]) {
      await textbox(page, `Teks pilihan ${label}`).fill(text);
    }
    await page.getByRole("radio", { name: "Jadikan pilihan B kunci jawaban" }).check();
    await expect(textbox(page, "Jawaban akhir")).toHaveCount(0);
    await expectNoHorizontalScroll(page, "the writing form");
    await expectNoAxeViolations(page, "the writing form");

    await page.getByRole("button", { name: "Simpan dan tulis lagi" }).click();
    await expect(page.getByText("Soal tersimpan di Bank Soal.")).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(textbox(page, "Teks soal")).toHaveValue("");

    await page.getByRole("radio", { name: "Isian singkat" }).check();
    await textbox(page, "Teks soal").fill(SHORT_STEM);
    await textbox(page, "Jawaban akhir").fill("42");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page).toHaveURL(SAVED_PATH, { timeout: NAVIGATION_TIMEOUT });
    await expect(page.getByText(SHORT_STEM)).toBeVisible();
    await expect(page.getByRole("button", { name: "Buat ulang" })).toHaveCount(0);
    await expectNoHorizontalScroll(page, "the saved question");
  });

  test("find them in the bank and add them to an assessment", async ({ page }) => {
    await page.goto(`/question-bank?q=${TOKEN}`);
    await expect(page.getByTestId("bank-count")).toHaveText(/^2 dari /);

    await page.goto("/assessment-builder");
    await page.getByRole("button", { name: "Buat asesmen" }).click();
    const form = page.getByRole("dialog", { name: "Asesmen baru" });
    await expect(form).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await form.getByLabel("Judul", { exact: true }).fill(TITLE);
    await form.getByRole("button", { name: "Buat asesmen" }).click();
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });

    await page.getByRole("link", { name: "Tambah soal dari Bank Soal" }).click();
    const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
    await expect(picker).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await picker.getByRole("searchbox", { name: "Cari soal" }).fill(TOKEN);
    await picker.getByRole("button", { name: "Terapkan" }).click();
    await expect(page).toHaveURL(new RegExp(`q=${TOKEN}`), {
      timeout: NAVIGATION_TIMEOUT,
    });
    const boxes = picker.getByRole("checkbox", { name: /^Pilih soal \d+$/ });
    await expect(boxes).toHaveCount(2);
    for (const box of await boxes.all()) await box.check();
    await picker.getByRole("button", { name: "Tambahkan 2 soal" }).click();
    await expect(
      picker
        .getByRole("status")
        .filter({ hasText: "2 soal ditambahkan, 0 dilewati karena sudah ada." }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  });
});
