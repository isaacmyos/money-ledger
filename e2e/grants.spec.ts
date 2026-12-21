// The Grants page under a place's Payees tab (site/pages/grants.ts), at phone and desktop widths:
// it loads under the production Content-Security-Policy without errors, passes axe (WCAG 2.2 AA)
// and fits the screen; each record is labeled, side by side on a desktop, and the Payees tab
// links to it.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";
import { firstOf, itemAt } from "../shared/must.ts";

const PAGES = {
  "a state with a checkbook, subawards and its own grant data": "/vt/agencies/grants/",
  "a city with a checkbook and subawards": "/tx/houston/agencies/grants/",
  "a state without a checkbook": "/tx/agencies/grants/",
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
  test.describe(`grants pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveText("Grants to organizations");
        await expect(page.locator("#gr-subawards")).toBeVisible();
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

test.describe("the grants page's records", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("labels each record and sets its tables side by side on a desktop", async ({ page }) => {
    await page.goto("/vt/agencies/grants/");
    await expect(page.locator(".gr-summary tbody tr")).toHaveCount(3);
    await expect(page.locator("#gr-checkbook")).toContainText("checkbook");
    await expect(page.locator("#gr-subawards")).toContainText("passed on");
    const cards = page.locator(".gr .g3").first().locator(":scope > *");
    const boxes = await cards.evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).getBoundingClientRect().top),
    );
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    expect(Math.abs(firstOf(boxes) - itemAt(boxes, 1))).toBeLessThan(4);
    await expect(page.getByText("never added together")).toBeVisible();
  });

  test("the Payees tab leads to it", async ({ page }) => {
    await page.goto("/vt/agencies/");
    await page.locator('a[href="/vt/agencies/grants/"]').first().click();
    await expect(page).toHaveURL(/\/vt\/agencies\/grants\/$/);
  });

  test("a state without a checkbook says why, and still lists its subawards", async ({ page }) => {
    await page.goto("/tx/agencies/grants/");
    await expect(page.locator(".gr")).toContainText("aren't on this site yet");
    await expect(page.locator(".gr table").first()).toBeVisible();
  });
});
