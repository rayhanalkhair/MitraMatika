import { expect, test, type Page } from "@playwright/test";
import { ANONYMOUS_STATE } from "./auth";

// Content-Security-Policy-Report-Only (lib/csp.ts, set per request by proxy.ts): the browser reports
// what the policy WOULD block and blocks nothing. This spec visits the key pages in the real
// browser and reads the browser's own violation events. A script violation fails the test (that
// is what would break the app once the policy is enforced); every other kind is listed in the
// report so it can be decided before enforcement. The dev server allows eval and runs Turbopack, so
// the soak that counts is on a Preview (a production build) in the owner's browser.

interface Violation {
  directive: string;
  blocked: string;
  disposition: string;
}
interface WithLog {
  __csp: Violation[];
}

async function watchViolations(page: Page) {
  await page.addInitScript(() => {
    const log: Violation[] = [];
    (window as unknown as WithLog).__csp = log;
    document.addEventListener("securitypolicyviolation", (event) => {
      log.push({
        directive: event.violatedDirective,
        blocked: event.blockedURI,
        disposition: event.disposition,
      });
    });
  });
}

async function visit(page: Page, path: string) {
  const response = await page.goto(path);
  const header = response?.headers()["content-security-policy-report-only"] ?? "";
  expect(header, `${path} sends the report-only policy with a nonce`).toContain(
    "'nonce-",
  );
  expect(response?.headers()["content-security-policy"], path).toBeUndefined();
  // Let the page's scripts, styles and first requests run.
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(1500);
  return page.evaluate(() => (window as unknown as WithLog).__csp);
}

// "style-src-elem blocked inline" repeated 30 times is one finding: group by line, with a count.
function grouped(lines: string[]): string {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  if (counts.size === 0) return "nothing";
  return [...counts].map(([line, n]) => `${line} (x${String(n)})`).join("\n");
}

const APP_PAGES = [
  "/home",
  "/generate",
  "/materials",
  "/question-bank",
  "/solve",
  "/settings",
  "/trash",
];

test.describe("signed in", () => {
  test("every key page reports no script violation, and its scripts carry the nonce", async ({
    page,
  }) => {
    await watchViolations(page);
    const seen: string[] = [];
    for (const path of APP_PAGES) {
      const violations = await visit(page, path);
      for (const v of violations)
        seen.push(`${path}: ${v.directive} blocked ${v.blocked}`);
      const nonced = await page.evaluate(
        () => [...document.scripts].filter((script) => script.nonce !== "").length,
      );
      expect(nonced, `${path} has scripts that carry the nonce`).toBeGreaterThan(0);
    }
    test.info().annotations.push({
      type: "csp-would-block",
      description: grouped(seen),
    });
    const scriptProblems = seen.filter((line) => line.includes("script-src"));
    expect(scriptProblems, seen.join("\n")).toEqual([]);
  });
});

test.describe("signed out", () => {
  test.use({ storageState: ANONYMOUS_STATE });

  test("the public pages report no script violation either", async ({ page }) => {
    await watchViolations(page);
    const seen: string[] = [];
    for (const path of ["/sign-in", "/sign-up", "/privacy"]) {
      const violations = await visit(page, path);
      for (const v of violations)
        seen.push(`${path}: ${v.directive} blocked ${v.blocked}`);
    }
    test.info().annotations.push({
      type: "csp-would-block",
      description: grouped(seen),
    });
    expect(
      seen.filter((line) => line.includes("script-src")),
      seen.join("\n"),
    ).toEqual([]);
  });
});
