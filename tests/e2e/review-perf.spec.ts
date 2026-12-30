import { expect, test, type Page } from "@playwright/test";
import {
  PHONE,
  pickTopic,
  questionCards,
  resetScenario,
  setScenario,
  waitForReviewReady,
  sendRequest,
  toQuestions,
} from "./helpers";

// Local only (E2E_PERF=1): a 20-question review on a phone-sized page with the CPU slowed 4x.
// The dev server is unminified, so page load is not measured; the budget covers what the teacher
// does on a loaded page (design 4): no long task over 200 ms, and a folded card fits the screen.
test.skip(!process.env.E2E_PERF, "local performance check: set E2E_PERF=1");

const LONG_TASK_BUDGET_MS = 200;

async function startLongTasks(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __longTasks: number[] };
    w.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__longTasks.push(entry.duration);
    }).observe({ type: "longtask", buffered: false });
  });
}

// The long tasks since the last call, then a fresh count.
async function longTasks(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __longTasks: number[] };
    const tasks = w.__longTasks;
    w.__longTasks = [];
    return tasks;
  });
}

test.describe("review page performance", () => {
  test.beforeEach(async ({ request }) => {
    await resetScenario(request);
    await setScenario(request, "valid");
  });
  test.afterEach(async ({ request }) => {
    await resetScenario(request);
  });

  test("20 questions at 390 px with the CPU 4x slower", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/generate");
    await pickTopic(page);
    await toQuestions(page);
    const more = page.getByRole("button", { name: "Tambah Pilihan ganda", exact: true });
    for (let i = 0; i < 15; i += 1) await more.click();
    await sendRequest(page);
    await page.waitForURL(/\/generate\/[0-9a-f-]{36}$/, { timeout: 120_000 });
    await waitForReviewReady(page, 20);

    // A folded multiple-choice card with a short stem fits one phone screen.
    const heights = await questionCards(page).evaluateAll((cards) =>
      cards.map((card) => card.getBoundingClientRect().height),
    );
    test.info().annotations.push({
      type: "card heights at 390 px",
      description: heights.map(Math.round).join(", "),
    });
    expect(Math.max(...heights)).toBeLessThanOrEqual(PHONE.height);

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await startLongTasks(page);

    // Unfold a key (KaTeX renders on expand), fold it, then approve a question (the list
    // re-renders). Each step is measured apart.
    const settle = () => page.waitForTimeout(1_000);
    const steps: Record<string, number[]> = {};
    const first = page.getByRole("article", { name: "Soal 1", exact: true });
    await settle();
    steps.idle = await longTasks(page);
    await first.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await expect(first.getByText("Langkah penyelesaian")).toBeVisible();
    await settle();
    steps.unfold = await longTasks(page);
    await first.getByRole("button", { name: "Kunci dan pembahasan" }).click();
    await settle();
    steps.fold = await longTasks(page);
    const third = page.getByRole("article", { name: "Soal 3", exact: true });
    await third.getByRole("button", { name: "Setujui", exact: true }).click();
    await expect(third.getByText("Disetujui", { exact: true })).toBeVisible();
    await settle();
    steps.approve = await longTasks(page);

    for (const [step, tasks] of Object.entries(steps)) {
      test.info().annotations.push({
        type: `long tasks (ms) at 4x, ${step}`,
        description: tasks.map(Math.round).join(", ") || "none",
      });
    }
    const worst = Math.max(0, ...Object.values(steps).flat());
    expect(worst).toBeLessThanOrEqual(LONG_TASK_BUDGET_MS);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  });
});
