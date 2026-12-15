// The payee ledger's pages under the Payees tab, at phone and desktop widths: they load under the
// production Content-Security-Policy without errors, pass axe (WCAG 2.2 AA) and fit the screen;
// the table of every payee loads its chunks, searches, filters by agency and year, and reads
// ?q= and ?agency=, and its "who each agency paid" section filters it.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { PayeeLedgerFile } from "../schema/checkbook-payees.ts";
import { payeePlan } from "../site/pages/payees.ts";

const ledger = JSON.parse(
  readFileSync("data/checkbooks/payees/27.json", "utf8"),
) as PayeeLedgerFile;
const plan = payeePlan(ledger);
const payee = [...plan.payees.values()][0]!;
const agency = ledger.agencies[0]!;

const PAGES = {
  "every payee": "/mn/agencies/payees/",
  payee: `/mn/agencies/payee/${payee}/`,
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
  test.describe(`payee pages at ${width}px`, () => {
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

test.describe("the table of every payee", () => {
  test("loads every chunk, then searches the whole list", async ({ page }) => {
    await page.goto("/mn/agencies/payees/");
    const status = page.locator("#pe-status");
    await expect(status).toContainText("Showing", { timeout: 20_000 });
    // A payee far down the list, beyond the rows drawn in the page.
    const small = ledger.payees[ledger.payees.length - 1]![0];
    await page.locator("#pe-q").fill(small);
    await expect(page.locator("#pe-table tbody tr").first()).toContainText(small);
    await page.locator("#pe-q").fill("zzzz no such payee");
    await expect(page.locator("#pe-empty")).toBeVisible();
  });

  test("filters by agency and year, and reads the address", async ({ page }) => {
    await page.goto(`/mn/agencies/payees/?agency=${agency.id}`);
    await expect(page.locator("#pe-h1")).toContainText(agency.name, { timeout: 20_000 });
    const top = ledger.payees[agency.years.at(-1)!.payees[0]![0]]![0];
    await expect(page.locator("#pe-table tbody tr").first()).toContainText(top);
    await page.locator("#pe-agency").selectOption("");
    const first = ledger.years[0]!.fiscalYear;
    await page.locator("#pe-year").selectOption(String(first));
    await expect(page.locator("#pe-h1")).toContainText(String(first));
    expect(page.url()).toContain(`year=${first}`);
    await page.goto("/mn/agencies/payees/?q=medica");
    await expect(page.locator("#pe-table tbody tr").first()).toContainText(/medica/i, {
      timeout: 20_000,
    });
  });

  test("drills down from the tab to the table, an agency and a payee", async ({ page }) => {
    await page.goto("/mn/agencies/");
    await page.locator('a[href="/mn/agencies/payees/"]').first().click();
    await expect(page.locator("h1")).toHaveText("Every payee");
    await page.locator("#pe-by-agency tbody th a").first().click();
    await expect(page.locator("#pe-h1")).toContainText(agency.name, { timeout: 20_000 });
    await page.goto(PAGES.payee);
    await expect(page.locator(".pe-crumbs")).toContainText("Every payee");
  });
});
