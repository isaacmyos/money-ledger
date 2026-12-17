// The Audits page's blocks beyond a place's own single audit (site/pages/findings-depth.ts), at
// phone and desktop widths: they load under the production Content-Security-Policy without errors,
// pass axe and fit the screen; the subrecipients' block says what it covers; a state's auditor's
// reports sit beside it on a desktop, or the page says why they aren't here; the intro's jump chip
// leads to them; and an agency page shows what came through it.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";

const PAGES = {
  "a state with its auditor's reports indexed": "/mn/audit-findings/",
  "a state whose auditor's site refuses automated tools": "/ak/audit-findings/",
  "a city": "/tx/houston/audit-findings/",
} as const;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

for (const width of [390, 1280]) {
  test.describe(`audits pages' subrecipients and reports at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        const sub = page.locator("#subrecipients");
        await sub.scrollIntoViewIfNeeded();
        await expect(sub).toBeVisible();
        await expect(sub.locator("table").first()).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(errors).toEqual([]);
        expect(await axeProblems(page)).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("the blocks' contents", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("Minnesota's subrecipients and its auditor's reports sit side by side", async ({ page }) => {
    await page.goto("/mn/audit-findings/");
    const sub = page.locator("#subrecipients");
    const rep = page.locator("#auditor-reports");
    await expect(rep.locator(".af-reps li").first()).toBeVisible();
    const [a, b] = await Promise.all([sub.boundingBox(), rep.boundingBox()]);
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
    expect(b!.x).toBeGreaterThan(a!.x + 100);
    await sub.locator("summary").click();
    await expect(sub).toContainText("Only federal money");
    await expect(sub.locator(".af-sub-covers")).toBeVisible();
    await expect(sub).toContainText("need a single audit");
    await expect(
      sub.locator('a[href^="https://app.fac.gov/dissemination/summary/"]').first(),
    ).toBeVisible();
  });

  test("the intro's jump chip leads to the subrecipients", async ({ page }) => {
    await page.goto("/mn/audit-findings/");
    await page.locator('.intro a[href="#subrecipients"]').click();
    await expect(page).toHaveURL(/#subrecipients$/);
    await expect(page.locator("#subrecipients")).toBeInViewport();
  });

  test("Alaska says why its auditor's reports aren't here", async ({ page }) => {
    await page.goto("/ak/audit-findings/");
    await expect(page.locator("#auditor-reports")).toContainText("rules for automated tools");
  });

  test("a Minnesota agency page shows what came through it", async ({ page }) => {
    await page.goto("/mn/agencies/department-of-agriculture/");
    const card = page.locator("#ag-depth");
    await expect(card).toContainText("Minnesota Department of Agriculture");
    await expect(card.locator("li a").first()).toBeVisible();
    expect(await axeProblems(page)).toEqual([]);
  });
});
