// The payroll layer of the Workforce tab and its pages, at phone and desktop widths: they load
// under the production Content-Security-Policy without errors, pass axe (WCAG 2.2 AA), fit the
// screen, and the job-title list filters as the reader types (and from ?q=).
import { expect, test, type Page } from "@playwright/test";
import { validatePayrollFile } from "../schema/payroll.ts";
import { readValidated } from "../shared/read-json.ts";
import { pagePlan } from "../site/pages/payroll.ts";
import { axeProblems } from "./axe.ts";
import { firstOf } from "../shared/must.ts";

const file = readValidated("data/payroll/27.json", validatePayrollFile);
const plan = pagePlan(file);
const agency = file.latest.agencies.find((a) =>
  (a.divisions ?? []).some((d) => plan.divisions.has(`${a.id}/${d.id}`)),
)!;
const division = (agency.divisions ?? []).find((d) => plan.divisions.has(`${agency.id}/${d.id}`))!;
const job = file.latest.jobs.find((j) => plan.jobs.has(j.id))!;

const PAGES = {
  "workforce tab": "/mn/workforce/",
  agency: `/mn/workforce/agency/${agency.id}/`,
  division: `/mn/workforce/agency/${agency.id}/${division.id}/`,
  "job title": `/mn/workforce/job/${job.id}/`,
  "every job title": "/mn/workforce/jobs/",
  "a state without a payroll file": "/tx/workforce/",
  // A city's calendar-year file with no pay rates or hire dates, and a state's with no hire dates.
  "los angeles, no pay rates": "/ca/los-angeles/workforce/",
  "los angeles every job title": "/ca/los-angeles/workforce/jobs/",
  "massachusetts, calendar years": "/ma/workforce/",
  // Salaries only, everyone who held a position in the year; and gross pay only.
  "oregon, no wages paid": "/or/workforce/",
  "oregon every job title": "/or/workforce/jobs/",
  "baltimore, gross pay only": "/md/baltimore/workforce/",
  // Whole-year headcounts with wages paid.
  "boston, whole-year headcount": "/ma/boston/workforce/",
  "nashville, whole-year headcount": "/tn/nashville/workforce/",
  "phoenix, gross pay only": "/az/phoenix/workforce/",
  "las vegas": "/nv/las-vegas/workforce/",
  "louisville, rates without a schedule": "/ky/louisville/workforce/",
  "missouri, gross pay only": "/mo/workforce/",
  "austin, no pay and no count date": "/tx/austin/workforce/",
  "milwaukee, why there's no payroll file": "/wi/milwaukee/workforce/",
  "virginia beach, one monthly roster": "/va/virginia-beach/workforce/",
  "seattle, monthly roster": "/wa/seattle/workforce/",
  "illinois, pay so far in the year": "/il/workforce/",
  "district of columbia, state and local scope": "/dc/workforce/",
  oklahoma: "/ok/workforce/",
  "memphis, yearly roster as of a month": "/tn/memphis/workforce/",
  "kansas city, no job level and dated counts": "/mo/kansas-city/workforce/",
  "charlotte, one quarterly snapshot a year": "/nc/charlotte/workforce/",
  "new york, filled positions": "/ny/workforce/",
  "washington, 2011 to 2013": "/wa/workforce/",
  "maryland, budgeted positions": "/md/workforce/",
  "texas, yearly average full-time equivalents": "/tx/workforce/",
  "san francisco, organization groups": "/ca/san-francisco/workforce/",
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
  test.describe(`payroll at ${width}px`, () => {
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

test.describe("the payroll layer", () => {
  test("shows the key figures above the fold on a desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/mn/workforce/");
    const kpis = page.locator(".kpis").first();
    await expect(kpis).toContainText("Median full-time salary");
    const box = await kpis.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(900);
  });

  test("filters and sorts every job title, and reads ?q=", async ({ page }) => {
    await page.goto("/mn/workforce/jobs/");
    const rows = page.locator("#pr-jobs-table tbody tr");
    expect(await rows.count()).toBe(file.latest.jobs.length);
    await page.locator("#pr-find").fill("trooper");
    const shown = page.locator("#pr-jobs-table tbody tr:not([hidden])");
    await expect(shown.first()).toContainText(/trooper/i);
    expect(await shown.count()).toBeLessThan(10);
    await page.locator("#pr-find").fill("zzzz no such title");
    await expect(page.locator("#pr-jobs-empty")).toBeVisible();
    await page.locator("#pr-find").fill("");
    // Sort by median salary: the first row pays the most.
    await page.getByRole("button", { name: "Median salary" }).click();
    await expect(page.getByRole("button", { name: "Median salary" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const pay = async (i: number) =>
      Number(((await rows.nth(i).locator("td").nth(1).textContent()) ?? "").replace(/[$,]/g, ""));
    expect(await pay(0)).toBeGreaterThanOrEqual(await pay(1));
    await page.goto("/mn/workforce/jobs/?q=nurse");
    await expect(page.locator("#pr-jobs-table tbody tr:not([hidden])").first()).toContainText(
      /nurse/i,
    );
  });

  test("sets county, bargaining unit and branch side by side, and shows every county on request", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/mn/workforce/");
    const tier = await page.locator("#pr-by-tier").boundingBox();
    const union = await page.locator("#pr-by-union").boundingBox();
    const county = await page.locator("#pr-by-county").boundingBox();
    // Branch and units share a row; counties sit under the branch.
    expect(Math.abs((tier?.y ?? 0) - (union?.y ?? 1))).toBeLessThan(2);
    expect(union?.x ?? 0).toBeGreaterThan((tier?.x ?? 0) + (tier?.width ?? 0) - 1);
    expect(Math.abs((county?.x ?? 0) - (tier?.x ?? 1))).toBeLessThan(2);
    const rows = page.locator("#pr-by-county tbody tr");
    const counties = file.latest.breakdowns!.county!.rows.length;
    await expect(rows.filter({ visible: true })).toHaveCount(12);
    const more = page.locator("#pr-by-county .st-more-in");
    await more.focus();
    await page.keyboard.press("Space");
    await expect(rows.filter({ visible: true })).toHaveCount(counties);
    expect(await axeProblems(page)).toEqual([]);
  });

  test("drills down from the tab to an agency and to a job title", async ({ page }) => {
    await page.goto("/mn/workforce/");
    await page.locator("#pr-agencies tbody th a").first().click();
    await expect(page.locator("h1")).toHaveText(firstOf(file.latest.agencies).name);
    await page.locator("#pr-agency-jobs tbody th a").first().click();
    await expect(page.locator(".pr-crumbs")).toContainText("Job titles");
  });
});
