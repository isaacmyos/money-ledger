// The Contracts page under a place's Payees tab (site/pages/contracts.ts), at phone and desktop
// widths: it loads under the production Content-Security-Policy without errors, passes axe (WCAG
// 2.2 AA) and fits the screen; its tables sit side by side on a desktop; it says contract values
// are not payments; and the Payees tab leads to it, or says why a place's contracts aren't here.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";
import { firstOf, itemAt } from "../shared/must.ts";

const PAGES = {
  "a city's contracts by year": "/il/chicago/agencies/contracts/",
  "a state's purchasing": "/nj/agencies/contracts/",
  "a city's list of open contracts": "/mi/detroit/agencies/contracts/",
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
  test.describe(`contracts pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveText(/^(Contracts|Purchasing)$/);
        await expect(page.locator(".gr-h2").first()).toBeVisible();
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

test.describe("the contracts page", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("sets its tables side by side on a desktop and says values aren't payments", async ({
    page,
  }) => {
    await page.goto("/il/chicago/agencies/contracts/");
    const cards = page.locator(".gr .g2").first().locator(":scope > *");
    const tops = await cards.evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).getBoundingClientRect().top),
    );
    expect(tops.length).toBe(2);
    expect(Math.abs(firstOf(tops) - itemAt(tops, 1))).toBeLessThan(4);
    await expect(page.locator(".page-head")).toContainText("not money paid");
    await expect(page.locator(".gr")).toContainText("the data as of");
  });

  test("the Payees tab leads to it", async ({ page }) => {
    await page.goto("/il/chicago/agencies/");
    await page.locator('a[href="/il/chicago/agencies/contracts/"]').first().click();
    await expect(page).toHaveURL(/\/il\/chicago\/agencies\/contracts\/$/);
  });

  test("a place without contract data says why on its Payees tab", async ({ page }) => {
    await page.goto("/wi/agencies/");
    await expect(page.locator("main")).toContainText("Contracts aren't on this site");
  });
});
