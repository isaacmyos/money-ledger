// "Budget and spending so far" on the Budget tab (site/pages/budget-execution.ts) and on an agency
// page (site/pages/agencies.ts), at phone and desktop widths: Massachusetts (all funds and the
// General Fund, a year in progress beside the last year ended), Los Angeles (the General Fund
// only), Austin (one year, programs with spending, the earlier years said as not published) and
// San Francisco (programs, budget only), and a Massachusetts agency. Each loads under the
// production Content-Security-Policy without errors, passes axe (WCAG 2.2 AA), fits the screen,
// states the year, the date the data runs to and the funds counted, and sorts without breaking.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";

const PAGES = {
  "Massachusetts budget": "/ma/budget/",
  "Los Angeles budget": "/ca/los-angeles/budget/",
  "Austin budget": "/tx/austin/budget/",
  "San Francisco budget": "/ca/san-francisco/budget/",
  "Massachusetts, Department of Revenue": "/ma/agencies/department-of-revenue/",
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
  test.describe(`budget and spending so far at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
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

test.describe("what the section says", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("Massachusetts puts the year in progress beside the last year ended", async ({ page }) => {
    await page.goto(PAGES["Massachusetts budget"]);
    const card = page.locator("#spending-so-far");
    await expect(card).toContainText("Budget and spending so far");
    const years = card.locator(".exec-year");
    await expect(years).toHaveCount(2);
    await expect(years.nth(0)).toContainText("in progress");
    await expect(years.nth(0)).toContainText("spending so far, not the year's total");
    await expect(years.nth(1)).toContainText("year ended");
    await expect(years.nth(0)).toContainText("All funds · data as of");
    const a = await years.nth(0).boundingBox();
    const b = await years.nth(1).boundingBox();
    expect(Math.abs(a!.y - b!.y)).toBeLessThan(4);
    expect(b!.x).toBeGreaterThan(a!.x);
    // Sorting by share spent shows the same table in that order (drawn by ui.js for a long table).
    await years.nth(0).getByText("Share spent", { exact: true }).click();
    await expect(years.nth(0).locator("tbody.st-by-1 tr").first()).toBeVisible();
    await expect(years.nth(0).locator("tbody.st-by-0")).toBeHidden();
  });

  test("Austin says the years its data leaves out, and shows programs with spending", async ({
    page,
  }) => {
    await page.goto(PAGES["Austin budget"]);
    await expect(page.locator("#spending-so-far")).toContainText(
      "Fiscal 2022, 2023, 2024, 2025: The dataset holds only the current budget year",
    );
    await expect(page.locator("#budget-programs")).toContainText("% spent");
  });

  test("San Francisco shows its budget by program and says there's no spending by program", async ({
    page,
  }) => {
    await page.goto(PAGES["San Francisco budget"]);
    await expect(page.locator("#spending-so-far")).toHaveCount(0);
    await expect(page.locator("#budget-programs")).toContainText(
      "The source publishes no spending by program",
    );
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 900 } });

  test("the two years stack, and the agency card links to the Budget tab's section", async ({
    page,
  }) => {
    await page.goto(PAGES["Massachusetts budget"]);
    const years = page.locator("#spending-so-far .exec-year");
    const a = await years.nth(0).boundingBox();
    const b = await years.nth(1).boundingBox();
    expect(b!.y).toBeGreaterThan(a!.y + a!.height - 1);
    await page.goto(PAGES["Massachusetts, Department of Revenue"]);
    const card = page.locator("#ag-spending");
    await expect(card).toContainText("Budget and spending so far");
    await expect(card).toContainText("In progress");
    await card.locator('a[href="/ma/budget/#spending-so-far"]').click();
    await expect(page.locator("#spending-so-far")).toBeVisible();
  });
});
