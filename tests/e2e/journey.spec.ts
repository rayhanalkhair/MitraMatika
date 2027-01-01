import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addKind,
  sendRequest,
  toQuestions,
  GENERATION_WAIT,
  NAVIGATION_TIMEOUT,
  T,
  createRequest,
  expectAllPassed,
  expectNoAxeViolations,
  expectNoHorizontalScroll,
  openAssessmentTab,
  pickTopic,
  questionCards,
  resetScenario,
  saveButton,
  setScenario,
  waitForReviewReady,
} from "./helpers";

// Saved questions are shared across runs of this file (both device projects use one database),
// so the bank assertions are relative to what was there before. The total, not the rows: a page
// holds 10.
const bankTotal = (page: Page) => page.getByTestId("bank-count");
const savedCount = (n: number) => `${String(n)} soal tersimpan`;

async function bankCount(page: Page): Promise<number> {
  await page.goto("/question-bank");
  await expect(page.getByRole("heading", { level: 1, name: "Bank Soal" })).toBeVisible();
  // An empty bank has no count line.
  const empty = page.getByText("Belum ada soal di Bank Soal", { exact: true });
  await expect(bankTotal(page).or(empty)).toBeVisible();
  return (await empty.isVisible())
    ? 0
    : Number.parseInt(await bankTotal(page).innerText(), 10);
}

test.describe("happy path", () => {
  test.describe.configure({ mode: "serial" });

  test("a question's picture: asked with the request, removed and added again", async ({
    page,
    request,
  }) => {
    await resetScenario(request);
    await setScenario(request, "stories");

    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    await page.getByText("Opsi lain").click();
    const pictures = page.getByRole("group", { name: "Gambar ilustrasi" });
    await expect(pictures.getByRole("radio", { name: "Tidak" })).toBeChecked();
    await pictures.getByText("Ya", { exact: true }).click();
    await sendRequest(page);
    await waitForReviewReady(page, 5);

    // The pictures are drawn after the questions, and the list keeps reading until they are.
    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    const picture = first.getByRole("img", { name: "Gambar ilustrasi: kebun, pohon" });
    const drawn = async () => {
      await expect(picture).toBeVisible({ timeout: GENERATION_WAIT });
      await picture.scrollIntoViewIfNeeded();
      await expect
        .poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
    };
    await drawn();
    await expectAllPassed(page);
    await expectNoHorizontalScroll(page, "review with pictures");
    await expectNoAxeViolations(page, "review with pictures");

    const menu = first.getByRole("button", { name: "Lainnya untuk soal 1" });
    await menu.click();
    await page.getByRole("menuitem", { name: "Hapus gambar" }).click();
    await expect(picture).toHaveCount(0);
    await expect(first.getByText("Gambar dihapus.")).toBeVisible();

    await menu.click();
    await page.getByRole("menuitem", { name: "Tambah gambar" }).click();
    await drawn();
    await menu.click();
    await expect(page.getByRole("menuitem", { name: "Ganti gambar" })).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("generate, review, save to the bank, find it again", async ({ page, request }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
    const banked = await bankCount(page);

    const requestId = await createRequest(page);
    await expect(
      page.getByRole("heading", { level: 1, name: T.topicTitle }),
    ).toBeVisible();

    // Five drafts, all checked by the automatic verifier once the job is done.
    await waitForReviewReady(page, 5);
    // Every card passed: no badge on any of them (only exceptions carry one).
    await expect(questionCards(page)).toHaveCount(5);
    await expectAllPassed(page);
    await expect(page.getByText(T.checking, { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole("heading", { level: 3, name: "Soal 1", exact: true }),
    ).toBeVisible();

    // The details sheet opens and closes.
    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    await first.getByRole("button", { name: "Lainnya untuk soal 1" }).click();
    await page.getByRole("menuitem", { name: "Detail pemeriksaan" }).click();
    const sheet = page.getByRole("dialog", { name: "Detail pemeriksaan soal 1" });
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Tutup" }).click();
    await expect(sheet).toBeHidden();

    // Approve card 1, reject card 2.
    const second = page.getByRole("article", { name: "Soal 2", exact: true });
    await first.getByRole("button", { name: "Setujui", exact: true }).click();
    await expect(first.getByText("Disetujui", { exact: true })).toBeVisible();
    await second.getByRole("button", { name: "Tolak", exact: true }).click();
    await expect(second.getByText("Ditolak", { exact: true })).toBeVisible();

    // Save the approved one.
    await expect(saveButton(page)).toHaveAccessibleName(
      /1 disetujui · Simpan ke bank|Simpan ke bank \(1\)/,
    );
    await saveButton(page).click();
    await expect(page.getByText("1 soal tersimpan", { exact: true })).toBeVisible();
    await expect(first.getByText("Tersimpan di Bank Soal")).toBeVisible();

    // The bank has one more row, newest first; its detail has no decision controls.
    await page.getByRole("link", { name: "Buka Bank Soal", exact: true }).click();
    await expect(page).toHaveURL(/\/question-bank$/, { timeout: NAVIGATION_TIMEOUT });
    await expect(bankTotal(page)).toHaveText(savedCount(banked + 1));
    await page.locator('a[href^="/question-bank/"]').first().click();
    await expect(page).toHaveURL(/\/question-bank\/[0-9a-f-]{36}$/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(
      page.getByRole("heading", { level: 1, name: "Detail soal" }),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expect(
      page.getByRole("heading", { level: 2, name: "Soal tersimpan" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Setujui" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tolak" })).toHaveCount(0);

    // Beranda: the request is under "Lanjutkan" with 3 of its 5 questions still undecided.
    await page.goto("/home");
    const pending = page.locator(`a[href="/generate/${requestId}"]`);
    await expect(
      page.getByRole("heading", { level: 2, name: "Lanjutkan" }),
    ).toBeVisible();
    await expect(pending).toBeVisible();
    await expect(pending).toContainText("3 dari 5 belum diputuskan");
  });
});

test.describe("every built type in one request", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeEach(async ({ request }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
  });
  // The assessment and its export are this test's own: leave none behind.
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("a mixed request is reviewed, edited, banked and exported", async ({ page }) => {
    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    const fewer = page.getByRole("button", {
      name: "Kurangi Pilihan ganda",
      exact: true,
    });
    for (let i = 0; i < 3; i += 1) await fewer.click();
    await page.getByRole("button", { name: "Tambah Isian singkat" }).click();
    await addKind(page, "Hitungan");
    await addKind(page, "PG kompleks: pilih semua");
    await addKind(page, "PG kompleks: Benar/Salah");
    await page.getByRole("button", { name: "Tambah Uraian" }).click();
    await addKind(page, "Menjodohkan");
    await addKind(page, "Pilihan ganda beralasan");
    await expect(page.getByText("Total 9 soal")).toBeVisible();
    await expectNoAxeViolations(page, "the composition");
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: GENERATION_WAIT });

    await waitForReviewReady(page, 9);
    const card = (n: number) =>
      page.getByRole("article", { name: `Soal ${String(n)}`, exact: true });
    // Only the open part of an uraian and of a two-tier question keeps a badge.
    for (const n of [1, 2, 3, 4, 5, 6, 8]) {
      await expect(card(n).locator("[data-status]")).toHaveCount(0);
    }
    for (const n of [7, 9]) {
      await expect(card(n).locator("[data-status]")).toHaveCount(1);
    }
    await expect(card(1)).toContainText("Pilihan ganda");
    const short = card(3);
    await expect(short).toContainText("Isian singkat");
    await expect(short).toContainText("Jawaban:");
    await expect(card(4)).toContainText("Tulis cara pengerjaannya.");
    const chooseAll = card(5);
    await expect(chooseAll).toContainText("Pilih semua jawaban yang benar.");
    await expect(chooseAll.getByRole("columnheader", { name: "Dipilih" })).toBeVisible();
    const statements = card(6);
    await expect(statements.getByRole("columnheader", { name: "Salah" })).toBeVisible();
    await expect(statements.getByText("Kunci", { exact: true })).toHaveCount(0);
    await statements.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(statements.getByText("Kunci", { exact: true })).toHaveCount(4);
    await short.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(short.getByText("Pembahasan", { exact: true })).toBeVisible();
    await expectNoAxeViolations(page, "a review with isian singkat");
    await expectNoHorizontalScroll(page, "a review with isian singkat");

    const essay = card(7);
    await expect(essay).toContainText("Tulis jawaban beserta caranya.");
    await essay.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(essay).toContainText("Poin penilaian");
    const twoTier = card(9);
    await expect(twoTier.getByRole("list", { name: "Alasan" })).toBeVisible();
    await twoTier.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expectNoAxeViolations(page, "a review with uraian and two-tier");
    await expectNoHorizontalScroll(page, "a review with uraian and two-tier");

    const matching = card(8);
    await expect(
      matching.getByRole("list", { name: "Pernyataan" }).getByRole("listitem"),
    ).toHaveCount(3);
    await expect(
      matching.getByRole("list", { name: "Pilihan" }).getByRole("listitem"),
    ).toHaveCount(4);
    await matching.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(matching).toContainText(/\(1\) [A-D], \(2\) [A-D], \(3\) [A-D]/);
    await expectNoAxeViolations(page, "a review with menjodohkan");
    await expectNoHorizontalScroll(page, "a review with menjodohkan");

    // The pair picker works from the keyboard; the pair is put back before saving.
    await matching.getByRole("button", { name: "Lainnya untuk soal 8" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const pair = page.getByRole("combobox", { name: "Pasangan pernyataan 1" });
    await expect(pair).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the menjodohkan editor");
    await expectNoHorizontalScroll(page, "the menjodohkan editor");
    const keyed = (await pair.textContent()) ?? "";
    const [away, back] = keyed.startsWith("A.")
      ? ["ArrowDown", "ArrowUp"]
      : ["ArrowUp", "ArrowDown"];
    const chosen = page.getByRole("option", { selected: true });
    for (const arrow of [away, back]) {
      await pair.press("Enter");
      await expect(chosen).toBeFocused();
      await page.keyboard.press(arrow);
      await page.keyboard.press("Enter");
      await expect(pair).toBeFocused();
    }
    await expect(pair).toHaveText(keyed);
    const why = page.getByRole("textbox", { name: "Pembahasan" });
    await why.fill(`${await why.inputValue()} Cocokkan satu per satu.`);
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);
    await expect(matching.locator("[data-status]")).toHaveCount(0);

    // Their editors open, pass axe and save.
    await essay.getByRole("button", { name: "Lainnya untuk soal 7" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const points = page.getByRole("textbox", { name: "Poin penilaian" });
    await expect(points).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the uraian editor");
    await expectNoHorizontalScroll(page, "the uraian editor");
    await points.fill(`${await points.inputValue()}\nMenulis kesimpulan.`);
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);

    await twoTier.getByRole("button", { name: "Lainnya untuk soal 9" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const reason = page.getByLabel("Teks alasan A");
    await expect(reason).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the two-tier editor");
    await expectNoHorizontalScroll(page, "the two-tier editor");
    await reason.fill(`${await reason.inputValue()} Itu saja.`);
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);

    // An edit of the isian singkat saves a new version.
    await short.getByRole("button", { name: "Lainnya untuk soal 3" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const accepted = page.getByLabel("Bentuk jawaban lain");
    await expect(accepted).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the isian singkat editor");
    await accepted.fill("202,0");
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);
    await short.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(short.getByText("202,0", { exact: true })).toBeVisible();

    // A change of the answer rule alone saves too.
    await short.getByRole("button", { name: "Lainnya untuk soal 3" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const rule = page.getByRole("button", { name: /^Aturan jawaban/ });
    await expect(async () => {
      if ((await rule.getAttribute("aria-expanded")) !== "true") await rule.click();
      // A radio that is already checked sends no change, so another one goes first.
      await page.getByRole("radio", { name: "Nilai tepat" }).check({ timeout: 1_000 });
      await page.getByRole("radio", { name: "Boleh selisih" }).check({ timeout: 1_000 });
      await page.getByLabel("Selisih paling besar").fill("0,5", { timeout: 1_000 });
      await expect(rule).toContainText("Boleh selisih sampai 0,5.", { timeout: 1_000 });
    }).toPass({ timeout: NAVIGATION_TIMEOUT });
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);
    const keyFold = short.getByRole("button", { name: "Kunci dan pembahasan" });
    if ((await keyFold.getAttribute("aria-expanded")) !== "true") await keyFold.click();
    await expect(short.getByText(/^Boleh selisih sampai 0,5\./)).toBeVisible();
    await short.getByRole("button", { name: "Lainnya untuk soal 3" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    await expect(rule).toContainText("Boleh selisih sampai 0,5.", {
      timeout: NAVIGATION_TIMEOUT,
    });
    await page.getByRole("button", { name: "Batal" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);

    // An edit of a statement of a PG kompleks does the same.
    await statements.getByRole("button", { name: "Lainnya untuk soal 6" }).click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    const first = page.getByLabel("Pernyataan 1", { exact: true });
    await expect(first).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "the PG kompleks editor");
    await expectNoHorizontalScroll(page, "the PG kompleks editor");
    await first.fill(`${await first.inputValue()} Benar adanya.`);
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 9);
    await expect(statements).toContainText("Benar adanya.");

    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      await card(n).getByRole("button", { name: "Setujui", exact: true }).click();
      await expect(card(n).getByText("Disetujui", { exact: true })).toBeVisible();
    }
    await saveButton(page).click();
    await expect(page.getByText("9 soal tersimpan", { exact: true })).toBeVisible();

    // Into an assessment: the picker lists the newest first, the nine just saved.
    await page.goto("/assessment-builder");
    await page.getByRole("button", { name: "Buat asesmen" }).click();
    const form = page.getByRole("dialog", { name: "Asesmen baru" });
    await expect(form).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await form
      .getByLabel("Judul", { exact: true })
      .fill(`Campuran ${String(Date.now())}`);
    await form.getByRole("button", { name: "Buat asesmen" }).click();
    await expect(page).toHaveURL(/\/assessment-builder\/[0-9a-f-]{36}$/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await page.getByRole("link", { name: "Tambah soal dari Bank Soal" }).click();
    const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
    await expect(picker).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
      await picker
        .getByRole("checkbox", { name: `Pilih soal ${String(n)}`, exact: true })
        .check();
    }
    await picker.getByRole("button", { name: "Tambahkan 9 soal" }).click();
    await expect(picker.getByRole("status")).toContainText("ditambahkan", {
      timeout: NAVIGATION_TIMEOUT,
    });
    await picker.getByRole("button", { name: "Tutup", exact: true }).click();
    await expect(picker).toBeHidden({ timeout: NAVIGATION_TIMEOUT });
    await expect(page.getByText("9 soal dalam 1 bagian", { exact: true })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    // The isian singkat and PG kompleks items show their answer in place of options.
    await expect(page.getByText("Jawaban akhir:")).toHaveCount(5);

    await openAssessmentTab(page, "Persetujuan dan ekspor");
    const approval = page.getByRole("region", { name: "Persetujuan" });
    await approval.getByRole("button", { name: "Setujui asesmen" }).click();
    const exports = page.getByRole("region", { name: "Ekspor dokumen" });
    await expect(exports).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await exports.getByRole("button", { name: "Ekspor dokumen" }).click();
    const files = page.getByRole("list", { name: "Berkas ekspor" });
    for (const name of ["Unduh Naskah soal (PDF)", "Unduh Naskah soal (Word)"]) {
      await expect(files.getByRole("link", { name, exact: true })).toBeVisible({
        timeout: 180_000,
      });
    }
    // Nothing was written as plain text or left out of the documents.
    await expect(exports.getByText(/^Soal \d+: /)).toHaveCount(0);

    await page.getByRole("link", { name: "Pratinjau dokumen" }).click();
    await expect(page.locator("iframe")).toHaveAttribute("srcdoc", /Jawaban: \.{10,}/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.locator("iframe")).toHaveAttribute("srcdoc", /Cara:/);
    await expect(page.locator("iframe")).toHaveAttribute(
      "srcdoc",
      /Pilih semua jawaban yang benar\./,
    );
    await expect(page.locator("iframe")).toHaveAttribute(
      "srcdoc",
      /<th>Pernyataan<\/th><th>Benar<\/th>/,
    );
    await expect(page.locator("iframe")).toHaveAttribute("srcdoc", /class="rule"/);
    await expect(page.locator("iframe")).toHaveAttribute("srcdoc", /Alasan:/);
    await expect(page.locator("iframe")).toHaveAttribute(
      "srcdoc",
      /<table class="matching">/,
    );
  });
});

test.describe("figures", () => {
  test.beforeEach(async ({ request }) => {
    await resetScenario(request);
    await setScenario(request, "figures");
  });
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("figures reach review, the editor, the assessment and its files", async ({
    page,
  }) => {
    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    await page.getByText("Opsi lain").click();
    const figureModes = page.getByRole("group", { name: "Gambar", exact: true });
    await expect(figureModes.getByRole("radio", { name: "Tanpa gambar" })).toBeChecked();
    await figureModes.getByText("Boleh bergambar", { exact: true }).click();
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: GENERATION_WAIT });
    await waitForReviewReady(page, 5);

    // One figure on each of the five cards; drafts of one batch have no fixed order.
    const circle = "Lingkaran berpusat di O, jari-jari 1 cm.";
    const holding = (figure: Locator) => questionCards(page).filter({ has: figure });
    await expect(holding(page.getByRole("img", { name: circle }))).toHaveCount(1);
    await expect(holding(page.getByRole("table"))).toHaveCount(1);
    await expect(holding(page.getByRole("img", { name: /^Segitiga ABC/ }))).toHaveCount(
      1,
    );
    await expect(holding(page.getByRole("img", { name: /^Diagram batang/ }))).toHaveCount(
      1,
    );
    await expect(
      holding(page.getByRole("img", { name: /^Bidang koordinat/ })),
    ).toHaveCount(1);
    // The second solve agreed with every question: figures did not get in its way.
    await expectAllPassed(page);
    await expectNoAxeViolations(page, "a review with figures");
    await expectNoHorizontalScroll(page, "a review with figures");

    await holding(page.getByRole("img", { name: circle }))
      .getByRole("button", { name: /^Lainnya untuk soal/ })
      .click();
    await page.getByRole("menuitem", { name: "Ubah soal" }).click();
    await expect(page.getByRole("button", { name: "Simpan versi baru" })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByRole("img", { name: circle })).toBeVisible();
    await expectNoAxeViolations(page, "the editor with a figure");
    await expectNoHorizontalScroll(page, "the editor with a figure");

    // The centre gets another name; the drawing follows, and the save makes a new version.
    await page.getByLabel("Nama pusat").fill("P");
    const renamed = "Lingkaran berpusat di P, jari-jari 1 cm.";
    await expect(page.getByRole("img", { name: renamed })).toBeVisible();
    await page.getByRole("button", { name: "Simpan versi baru" }).click();
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}/, { timeout: NAVIGATION_TIMEOUT });
    await waitForReviewReady(page, 5);
    await expect(holding(page.getByRole("img", { name: renamed }))).toHaveCount(1);

    for (const n of [1, 2, 3, 4, 5]) {
      const card = page.getByRole("article", { name: `Soal ${String(n)}`, exact: true });
      await card.getByRole("button", { name: "Setujui", exact: true }).click();
      await expect(card.getByText("Disetujui", { exact: true })).toBeVisible();
    }
    await saveButton(page).click();
    await expect(page.getByText("5 soal tersimpan", { exact: true })).toBeVisible();

    await page.goto("/assessment-builder");
    await page.getByRole("button", { name: "Buat asesmen" }).click();
    const form = page.getByRole("dialog", { name: "Asesmen baru" });
    await expect(form).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await form
      .getByLabel("Judul", { exact: true })
      .fill(`Bergambar ${String(Date.now())}`);
    await form.getByRole("button", { name: "Buat asesmen" }).click();
    await expect(page).toHaveURL(/\/assessment-builder\/[0-9a-f-]{36}$/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await page.getByRole("link", { name: "Tambah soal dari Bank Soal" }).click();
    const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
    await expect(picker).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    for (const n of [1, 2, 3, 4, 5]) {
      await picker
        .getByRole("checkbox", { name: `Pilih soal ${String(n)}`, exact: true })
        .check();
    }
    await picker.getByRole("button", { name: "Tambahkan 5 soal" }).click();
    await expect(picker.getByRole("status")).toContainText("ditambahkan", {
      timeout: NAVIGATION_TIMEOUT,
    });
    await picker.getByRole("button", { name: "Tutup", exact: true }).click();
    await expect(picker).toBeHidden({ timeout: NAVIGATION_TIMEOUT });
    await expect(page.getByText("5 soal dalam 1 bagian", { exact: true })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByRole("img", { name: renamed })).toBeVisible();
    await expectNoAxeViolations(page, "an assessment with figures");
    await expectNoHorizontalScroll(page, "an assessment with figures");

    await openAssessmentTab(page, "Persetujuan dan ekspor");
    const approval = page.getByRole("region", { name: "Persetujuan" });
    await approval.getByRole("button", { name: "Setujui asesmen" }).click();
    const exports = page.getByRole("region", { name: "Ekspor dokumen" });
    await expect(exports).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await exports.getByRole("button", { name: "Ekspor dokumen" }).click();
    const files = page.getByRole("list", { name: "Berkas ekspor" });
    for (const name of ["Unduh Naskah soal (PDF)", "Unduh Naskah soal (Word)"]) {
      await expect(files.getByRole("link", { name, exact: true })).toBeVisible({
        timeout: 180_000,
      });
    }
    // No figure was left out of a file (the Word picture is drawn inside the server).
    await expect(exports.getByText("Perlu diperiksa", { exact: true })).toHaveCount(0);

    await page.getByRole("link", { name: "Pratinjau dokumen" }).click();
    const preview = page.locator("iframe");
    await expect(preview).toHaveAttribute("srcdoc", /aria-label="Segitiga ABC/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(preview).toHaveAttribute("srcdoc", /class="figure-table"/);
  });
});

test.describe("a stimulus set", () => {
  test.beforeEach(async ({ request }) => {
    await resetScenario(request);
  });
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  const STIMULUS = "Tarif parkir di pasar adalah Rp2.000 per jam.";
  const CHANGED = "Tarif parkir di pasar naik menjadi Rp3.000 per jam.";

  test("a set is written, edited, banked, assessed and printed once", async ({
    page,
  }) => {
    // Two questions of their own and one set of three.
    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    for (let i = 0; i < 3; i += 1) {
      await page
        .getByRole("button", { name: "Kurangi Pilihan ganda", exact: true })
        .click();
    }
    await addKind(page, "Soal berstimulus");
    await expect(page.getByText("Total 5 soal", { exact: true })).toBeVisible();
    await expectNoAxeViolations(page, "the composition with a set");
    await expectNoHorizontalScroll(page, "the composition with a set");
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: GENERATION_WAIT });
    await waitForReviewReady(page, 5);

    const group = page.getByRole("group", { name: "Stimulus (soal 3–5)" });
    await expect(group.getByRole("article")).toHaveCount(3);
    await expect(group.getByText(STIMULUS)).toBeVisible();
    // The second solve read the stimulus and agreed.
    await expectAllPassed(page);
    await expectNoAxeViolations(page, "a review with a set");
    await expectNoHorizontalScroll(page, "a review with a set");

    await group.getByRole("button", { name: "Ubah stimulus" }).click();
    await group.getByLabel("Teks stimulus").fill(CHANGED);
    await expectNoAxeViolations(page, "the stimulus editor");
    await group.getByRole("button", { name: "Simpan stimulus" }).click();
    await expect(page.getByText(CHANGED)).toBeVisible({ timeout: NAVIGATION_TIMEOUT });

    for (const n of [1, 2, 3, 4, 5]) {
      const card = page.getByRole("article", { name: `Soal ${String(n)}`, exact: true });
      await card.getByRole("button", { name: "Setujui", exact: true }).click();
      await expect(card.getByText("Disetujui", { exact: true })).toBeVisible();
    }
    await saveButton(page).click();
    await expect(page.getByText("5 soal tersimpan", { exact: true })).toBeVisible();

    await page.goto("/question-bank?stimulus=1");
    await expect(
      page.getByRole("group", { name: "Soal berstimulus" }).first(),
    ).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await expectNoAxeViolations(page, "a bank with a set");
    await expectNoHorizontalScroll(page, "a bank with a set");

    await page.goto("/assessment-builder");
    await page.getByRole("button", { name: "Buat asesmen" }).click();
    const form = page.getByRole("dialog", { name: "Asesmen baru" });
    await expect(form).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await form
      .getByLabel("Judul", { exact: true })
      .fill(`Berstimulus ${String(Date.now())}`);
    await form.getByRole("button", { name: "Buat asesmen" }).click();
    await expect(page).toHaveURL(/\/assessment-builder\/[0-9a-f-]{36}$/, {
      timeout: NAVIGATION_TIMEOUT,
    });
    await page.getByRole("link", { name: "Tambah soal dari Bank Soal" }).click();
    const picker = page.getByRole("dialog", { name: /^Tambah soal ke / });
    await expect(picker).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    // Among questions saved together, those of the set are listed first: one brings all three.
    await picker.getByRole("checkbox", { name: "Pilih soal 1", exact: true }).check();
    await picker.getByRole("button", { name: "Tambahkan 1 soal" }).click();
    await expect(picker.getByRole("status")).toContainText("ditambahkan", {
      timeout: NAVIGATION_TIMEOUT,
    });
    await picker.getByRole("button", { name: "Tutup", exact: true }).click();
    await expect(picker).toBeHidden({ timeout: NAVIGATION_TIMEOUT });
    await expect(page.getByText("3 soal dalam 1 bagian", { exact: true })).toBeVisible({
      timeout: NAVIGATION_TIMEOUT,
    });
    await expect(page.getByText(CHANGED)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Turunkan soal 1" })).toBeDisabled();
    await expectNoAxeViolations(page, "an assessment with a set");
    await expectNoHorizontalScroll(page, "an assessment with a set");

    await openAssessmentTab(page, "Persetujuan dan ekspor");
    const approval = page.getByRole("region", { name: "Persetujuan" });
    await approval.getByRole("button", { name: "Setujui asesmen" }).click();
    const exports = page.getByRole("region", { name: "Ekspor dokumen" });
    await expect(exports).toBeVisible({ timeout: NAVIGATION_TIMEOUT });
    await exports.getByRole("button", { name: "Ekspor dokumen" }).click();
    const files = page.getByRole("list", { name: "Berkas ekspor" });
    for (const name of ["Unduh Naskah soal (PDF)", "Unduh Naskah soal (Word)"]) {
      await expect(files.getByRole("link", { name, exact: true })).toBeVisible({
        timeout: 180_000,
      });
    }

    await page.getByRole("link", { name: "Pratinjau dokumen" }).click();
    await expect(page.locator("iframe")).toHaveAttribute(
      "srcdoc",
      /Bacalah teks berikut untuk menjawab soal nomor 1–3\./,
      { timeout: NAVIGATION_TIMEOUT },
    );
  });
});
