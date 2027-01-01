import { expect, test, type Page } from "@playwright/test";
import {
  chooseOption,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  resetScenario,
  NAVIGATION_TIMEOUT,
  openAssessmentTab,
  T,
} from "./helpers";

// A teacher writes questions, watches the background check answer them, finds them in the bank and
// puts them in an assessment. Saved questions stay in the database across runs and device projects,
// so they carry a token.
const TOKEN = `tulis${String(Date.now())}`;
const TOPIC = "Sistem Persamaan Linear Dua Variabel (SPLDV)";
const TITLE = `Latihan ${TOKEN}`;
const CHOICE_STEM = `Berapa 3 + 4? (${TOKEN})`;
const SHORT_STEM = `Berapa 6 x 7? (${TOKEN})`;
const WRONG_TOKEN = `salah${String(Date.now())}`;
// The scripted AI disagrees with a stem that holds this word.
const WRONG_STEM = `Berapa 8 + 8? BEDA (${WRONG_TOKEN})`;
// Its own token: the bank test below counts the questions of the first one.
const RULE_STEM = `Berapa 22 dibagi 3? (aturan${String(Date.now())})`;
const SAVED_PATH = /\/question-bank\/[0-9a-f-]{36}\?saved=1$/;

const textbox = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });

// A new assessment holding the bank questions that carry the token; the picker stays open.
async function addToNewAssessment(
  page: Page,
  title: string,
  token: string,
  count: number,
) {
  await page.goto("/assessment-builder");
  await page.getByRole("button", { name: "Buat asesmen" }).click();
  const form = page.getByRole("dialog", { name: "Asesmen baru" });
  await expect(form).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  await form.getByLabel("Judul", { exact: true }).fill(title);
  await form.getByRole("button", { name: "Buat asesmen" }).click();
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({
    timeout: NAVIGATION_TIMEOUT,
  });

  await page.getByRole("link", { name: "Tambah soal dari Bank Soal" }).click();
  const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
  await expect(picker).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  await picker.getByRole("searchbox", { name: "Cari soal" }).fill(token);
  await picker.getByRole("button", { name: "Terapkan" }).click();
  await expect(page).toHaveURL(new RegExp(`q=${token}`), {
    timeout: NAVIGATION_TIMEOUT,
  });
  const boxes = picker.getByRole("checkbox", { name: /^Pilih soal \d+$/ });
  await expect(boxes).toHaveCount(count);
  for (const box of await boxes.all()) await box.check();
  await picker.getByRole("button", { name: `Tambahkan ${String(count)} soal` }).click();
  await expect(
    picker.getByRole("status").filter({
      hasText: `${String(count)} soal ditambahkan, 0 dilewati karena sudah ada.`,
    }),
  ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
}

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
    // The page says it is being checked and then, by itself, what was found.
    await expect(page.getByText("Jawaban AI sama dengan kunci Anda.")).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(
      page.getByText("Pemeriksaan ini dilakukan AI dan bisa keliru."),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Buat ulang" })).toHaveCount(0);
    await expectNoHorizontalScroll(page, "the saved question");
  });

  test("a question the check disagrees with can be kept and put in an assessment", async ({
    page,
  }) => {
    await page.goto("/question-bank/new");
    await chooseOption(page, "Kelas", `Kelas ${String(T.topicGrade)}`);
    await chooseOption(page, "Topik", TOPIC);
    await page.getByRole("radio", { name: "Isian singkat" }).check();
    await textbox(page, "Teks soal").fill(WRONG_STEM);
    await textbox(page, "Jawaban akhir").fill("16");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page).toHaveURL(SAVED_PATH, { timeout: NAVIGATION_TIMEOUT });

    await expect(page.getByText("Aplikasi mendapat 999, kunci Anda 16.")).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByRole("button", { name: "Periksa lagi" })).toHaveCount(0);
    await expectNoHorizontalScroll(page, "a disagreement");
    await expectNoAxeViolations(page, "a disagreement");
    // The box of the check has one, and so has the card of the question.
    await expect(page.getByRole("link", { name: "Ubah soal" }).first()).toBeVisible();

    await page.getByRole("button", { name: "Kunci saya benar" }).click();
    const dialog = page.getByRole("dialog", { name: "Kunci saya benar" });
    await textbox(page, "Catatan").fill("Sudah saya hitung ulang, 16 benar.");
    await expectNoAxeViolations(page, "keeping the key");
    await dialog.getByRole("button", { name: "Simpan catatan" }).click();
    await expect(page.getByText("Anda sudah memastikan kunci ini benar")).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByText("Sudah saya hitung ulang, 16 benar.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Kunci saya benar" })).toHaveCount(0);
    await expectNoHorizontalScroll(page, "a kept key");

    await addToNewAssessment(page, `Latihan ${WRONG_TOKEN}`, WRONG_TOKEN, 1);
    const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
    await picker.getByRole("button", { name: "Tutup", exact: true }).click();
    await expect(picker).toBeHidden({ timeout: NAVIGATION_TIMEOUT });
    await openAssessmentTab(page, "Persetujuan dan ekspor");
    await page
      .getByRole("region", { name: "Persetujuan" })
      .getByRole("button", { name: "Setujui asesmen" })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Asesmen disetujui." }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
  });

  test("the answer rule chosen while writing is still chosen in the editor", async ({
    page,
  }) => {
    await page.goto("/question-bank/new");
    await chooseOption(page, "Kelas", `Kelas ${String(T.topicGrade)}`);
    await chooseOption(page, "Topik", TOPIC);
    await page.getByRole("radio", { name: "Isian singkat" }).check();
    await textbox(page, "Teks soal").fill(RULE_STEM);
    await textbox(page, "Jawaban akhir").fill("7,3");

    const fold = page.getByRole("button", { name: /^Aturan jawaban/ });
    await expect(async () => {
      if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
      // A radio that is already checked sends no change, so another one goes first.
      await page.getByRole("radio", { name: "Nilai tepat" }).check({ timeout: 1_000 });
      await page.getByRole("radio", { name: "Dibulatkan" }).check({ timeout: 1_000 });
      await page.getByRole("radio", { name: "1 desimal" }).check({ timeout: 1_000 });
      await expect(fold).toContainText("Dibulatkan sampai 1 desimal.", {
        timeout: 1_000,
      });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
    await expectNoHorizontalScroll(page, "the open answer rule");
    await expectNoAxeViolations(page, "the open answer rule");
    await page.getByRole("button", { name: "Simpan", exact: true }).click();
    await expect(page).toHaveURL(SAVED_PATH, { timeout: NAVIGATION_TIMEOUT });
    await expect(
      page.getByRole("article").getByText("Dibulatkan sampai 1 desimal."),
    ).toBeVisible();

    await page.getByRole("link", { name: "Ubah soal" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Ubah soal" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(fold).toContainText("Dibulatkan sampai 1 desimal.");
    await expect(async () => {
      if ((await fold.getAttribute("aria-expanded")) !== "true") await fold.click();
      await expect(page.getByRole("radio", { name: "1 desimal" })).toBeChecked({
        timeout: 1_000,
      });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
  });

  test("find them in the bank and add them to an assessment", async ({ page }) => {
    await page.goto(`/question-bank?q=${TOKEN}`);
    await expect(page.getByTestId("bank-count")).toHaveText(/^2 dari /);

    await addToNewAssessment(page, TITLE, TOKEN, 2);
  });
});
