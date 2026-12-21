// The Tax breaks page under a state's Revenue tab (site/pages/tax-breaks.ts) and the Capital page
// under a place's Budget tab (site/pages/capital.ts), at phone and desktop widths: each loads
// under the production Content-Security-Policy without errors, passes axe (WCAG 2.2 AA) and fits
// the screen; the report and its definitions sit side by side on a desktop; neither adds what its
// source says can't be added; and the Revenue and Budget tabs lead to them.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";
import { firstOf, itemAt } from "../shared/must.ts";

const PAGES = {
  "a state's tax breaks from a spreadsheet": ["/mn/revenue/tax-breaks/", "Tax breaks"],
  "a state's tax breaks from web tables": ["/ny/revenue/tax-breaks/", "Tax breaks"],
  "a state's tax breaks from a PDF": ["/nc/revenue/tax-breaks/", "Tax breaks"],
  "a city's capital budget by year": ["/ny/new-york-city/budget/capital/", "Capital budget"],
  "a city's capital plan": ["/ma/boston/budget/capital/", "Capital plan"],
  "a city's active capital projects": ["/tx/austin/budget/capital/", "Capital projects"],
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
  test.describe(`tax breaks and capital pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, [path, title]] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveText(title);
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

test.describe("the tax breaks and capital pages", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("set the report beside its own words on a desktop, and add nothing", async ({ page }) => {
    await page.goto("/nc/revenue/tax-breaks/");
    const cards = page.locator(".gr .g2").first().locator(":scope > *");
    const tops = await cards.evaluateAll((els) =>
      els.map((e) => (e as HTMLElement).getBoundingClientRect().top),
    );
    expect(tops.length).toBe(2);
    expect(Math.abs(firstOf(tops) - itemAt(tops, 1))).toBeLessThan(4);
    await expect(page.locator(".page-head")).toContainText("aren't added up here");
    await expect(page.locator(".gr")).toContainText("provided for comparative purposes only");
  });

  test("lead from the Revenue and Budget tabs", async ({ page }) => {
    await page.goto("/mn/revenue/");
    await page.getByRole("link", { name: "Tax breaks" }).click();
    await expect(page).toHaveURL(/\/mn\/revenue\/tax-breaks\/$/);
    await page.goto("/ca/san-francisco/budget/");
    await page.getByRole("link", { name: "Capital budget" }).click();
    await expect(page).toHaveURL(/\/ca\/san-francisco\/budget\/capital\/$/);
    await expect(page.locator(".page-head")).toContainText("not money paid");
  });
});
