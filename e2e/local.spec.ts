// The Local tab and its pages, at phone and desktop widths: they load under the production
// Content-Security-Policy without errors, pass axe (WCAG 2.2 AA) and fit the screen; the table of
// every local government loads its year files, searches, filters by kind and year, switches to
// per-resident figures and reads the address; and it works without JavaScript.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = {
  "local tab": "/mn/local/",
  county: "/mn/local/hennepin-county/",
  "school district": "/mn/local/anoka-hennepin-school-district-11/",
  "cities, under the local tab": "/mn/cities/",
} as const;

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

for (const width of [390, 1280]) {
  test.describe(`local pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveCount(1);
        await page.waitForLoadState("networkidle");
        expect(errors).toEqual([]);
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
        expect(violations.map((v) => `${v.id}: ${v.nodes.length} × ${v.help}`)).toEqual([]);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("the table of every local government", () => {
  test("searches every government, not only the rows drawn in the page", async ({ page }) => {
    await page.goto("/mn/local/");
    await expect(page.locator("#lg-status")).toContainText("Showing", { timeout: 20_000 });
    // A township far down the list.
    await page.locator("#lg-q").fill("Aastad");
    await expect(page.locator("#lg-table tbody tr").first()).toContainText("Aastad Township");
    await page.locator("#lg-q").fill("zzzz no such government");
    await expect(page.locator("#lg-empty")).toBeVisible();
  });

  test("filters by kind and year, shows per resident, and reads the address", async ({ page }) => {
    await page.goto("/mn/local/?type=county");
    await expect(page.locator("#lg-table tbody tr").first()).toContainText("Hennepin County", {
      timeout: 20_000,
    });
    await page.locator(".lg-per [data-show='per']").click();
    await expect(page.locator("#lg-h2")).toHaveText("Spending per resident");
    expect(page.url()).toContain("per=1");
    await page.locator("#lg-year").selectOption("2024");
    await expect(page.locator("#lg-status")).toContainText("a sample");
    expect(page.url()).toContain("year=2024");
    await page.goto("/mn/local/?q=minneapolis&type=municipality");
    const link = page.locator("#lg-table tbody tr").first().locator("a");
    await expect(link).toHaveAttribute("href", "/mn/minneapolis/", { timeout: 20_000 });
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the tab still shows the largest governments, linked", async ({ page }) => {
    await page.goto("/mn/local/");
    await expect(page.locator("#lg-table tbody tr")).toHaveCount(150);
    await expect(page.locator("#lg-table tbody tr").first()).toContainText("Hennepin County");
    await expect(page.locator(".js-only").first()).toBeHidden();
  });
});
