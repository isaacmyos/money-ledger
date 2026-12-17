// The agency pages (site/pages/agencies.ts) at phone and desktop widths: Minnesota's Department of
// Human Services, New York City's Department of Education, Kansas City's Fire Department, Texas's
// Health and Human Services Commission, and three of the places reviewed later: California's State
// University (one budget line, the checkbook's campuses), Baltimore's Public Works (the payroll's
// divisions) and Nashville's Police Department (no checkbook). Each loads under the production
// Content-Security-Policy without errors, passes axe (WCAG 2.2 AA), fits the screen, says what it
// joins and what it lacks, and links on to the pages it summarizes.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";

const PAGES = {
  "Minnesota, Department of Human Services": "/mn/agencies/department-of-human-services/",
  "New York City, Department of Education": "/ny/new-york-city/agencies/department-of-education/",
  "Kansas City, Fire": "/mo/kansas-city/agencies/fire/",
  "Texas, Health and Human Services Commission":
    "/tx/agencies/health-and-human-services-commission/",
  "California, California State University": "/ca/agencies/california-state-university/",
  "Baltimore, Public Works": "/md/baltimore/agencies/public-works/",
  "Nashville, Police Department": "/tn/nashville/agencies/police-department/",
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
  test.describe(`agency pages at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly and passes axe`, async ({ page }) => {
        const errors = watchErrors(page);
        const response = await page.goto(path);
        expect(response?.status()).toBe(200);
        await expect(page.locator("h1")).toHaveCount(1);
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

test.describe("what the pages say", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("Minnesota's joins payments, payees, budget, staff and findings side by side", async ({
    page,
  }) => {
    await page.goto(PAGES["Minnesota, Department of Human Services"]);
    await expect(page.locator("h1")).toHaveText("Department of Human Services");
    for (const id of ["ag-paid", "ag-payees", "ag-budget", "ag-staff", "ag-findings"])
      await expect(page.locator(`#${id}`)).toBeVisible();
    // Payments beside payees, budget beside staff, on a wide screen.
    const paid = await page.locator("#ag-paid").boundingBox();
    const payees = await page.locator("#ag-payees").boundingBox();
    expect(Math.abs(paid!.y - payees!.y)).toBeLessThan(4);
    expect(payees!.x).toBeGreaterThan(paid!.x);
    await expect(page.locator("#ag-payees")).toContainText("People are never named");
    // On to the Workforce tab's page for the same agency, and back.
    await page.locator('#ag-staff a[href="/mn/workforce/agency/human-services-dept/"]').click();
    await expect(page.locator("h1")).toHaveText("Human Services Dept");
    await page.locator('a[href="/mn/agencies/department-of-human-services/"]').first().click();
    await expect(page.locator("h1")).toHaveText("Department of Human Services");
  });

  test("a payee on Minnesota's page opens the payee's own page", async ({ page }) => {
    await page.goto(PAGES["Minnesota, Department of Human Services"]);
    const link = page.locator('#ag-payees a[href^="/mn/agencies/payee"]').first();
    const name = (await link.textContent())!.trim();
    await link.click();
    await expect(page.locator("h1")).toHaveText(name);
  });

  test("New York City's says it has no checkbook, and lists the payroll's groupings", async ({
    page,
  }) => {
    await page.goto(PAGES["New York City, Department of Education"]);
    await expect(page.locator("#ag-paid")).toHaveCount(0);
    await expect(page.locator("main")).toContainText("no checkbook for New York City");
    await expect(page.locator("#ag-staff")).toContainText("DEPT OF ED PEDAGOGICAL");
    await expect(page.locator("#ag-budget")).toContainText("Department of Education");
  });

  test("Kansas City's keeps cost centers apart from departments", async ({ page }) => {
    await page.goto(PAGES["Kansas City, Fire"]);
    await expect(page.locator("main")).toContainText(
      "The checkbook records cost centers, not departments",
    );
    await expect(page.locator("#ag-staff")).toContainText("KCFD");
  });

  test("Texas's budget table links back from the Budget tab", async ({ page }) => {
    await page.goto("/tx/budget/");
    await page
      .locator('a[href="/tx/agencies/health-and-human-services-commission/"]')
      .first()
      .click();
    await expect(page.locator("h1")).toHaveText("Health and Human Services Commission");
    await expect(page.locator("#ag-findings")).toContainText(
      "Health and Human Services Commission",
    );
  });
});
