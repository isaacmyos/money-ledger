// The header search on a place's pages (site/pages/place-search.ts, site/ui/search-rank.ts): the
// place's own index loads only once search has focus; typing a known agency, payee, job title or
// local government lists it in its group and lands on its page; arrows and Enter work; the count
// is announced; and the open list passes axe at phone and desktop widths.
import { expect, test, type Page } from "@playwright/test";
import { axeProblems } from "./axe.ts";

/**
 * Place page, what to type, the group it shows in, the option's name, where it lands. An agency the
 * crosswalk joins lands on its joined page (site/pages/agencies.ts).
 */
const CASES: [string, string, string, string, RegExp][] = [
  [
    "/mn/",
    "human services",
    "Agencies",
    "Department of Human Services",
    /\/mn\/agencies\/department-of-human-services\/$/,
  ],
  ["/mn/spending/", "blue plus", "Payees", "BLUE PLUS", /\/mn\/agencies\/payee\/blue-plus\/$/],
  [
    "/mn/workforce/",
    "community college fac",
    "Job titles",
    "Community College Faculty",
    /\/mn\/workforce\/job\/community-college-faculty\/$/,
  ],
  [
    "/mn/local/",
    "hennepin county",
    "Local governments",
    "Hennepin County",
    /\/mn\/local\/hennepin-county\/$/,
  ],
  [
    "/ny/new-york-city/",
    "police department",
    "Departments",
    "POLICE DEPARTMENT",
    /\/ny\/new-york-city\/agencies\/police-department\/$/,
  ],
  [
    "/ny/new-york-city/budget/",
    "teacher",
    "Job titles",
    "TEACHER",
    /\/ny\/new-york-city\/workforce\/job\/teacher\/$/,
  ],
  [
    "/mo/kansas-city/",
    "snow and ice",
    "Cost centers and departments",
    "Snow And Ice Removal",
    /\/mo\/kansas-city\/agencies\/payees\/\?agency=snow-and-ice-removal#pe-all$/,
  ],
  [
    "/mo/kansas-city/agencies/",
    "northern trust",
    "Payees",
    "THE NORTHERN TRUST COMPANY",
    /\/mo\/kansas-city\/agencies\/payee\/northern-trust-company\/$/,
  ],
  [
    "/tx/",
    "criminal justice",
    "Agencies",
    "Department of Criminal Justice",
    /\/tx\/agencies\/texas-department-of-criminal-justice\/$/,
  ],
  [
    "/tx/revenue/",
    "harris county",
    "Local governments",
    "Harris County",
    /\/tx\/local\/harris-county\/$/,
  ],
];

async function type(page: Page, text: string): Promise<void> {
  const input = page.locator("#site-search");
  await input.focus();
  await input.pressSequentially(text);
  await expect(page.locator("#site-results")).toBeVisible();
}

test.describe("search on a place's pages", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  for (const [path, text, group, name, lands] of CASES)
    test(`${path}: "${text}" finds ${name} under ${group}`, async ({ page }) => {
      await page.goto(path);
      await type(page, text);
      const g = page.getByRole("group", { name: group, exact: true });
      const option = g.getByRole("option").filter({ hasText: name }).first();
      await expect(option).toBeVisible();
      await option.click();
      await expect(page).toHaveURL(lands);
      await expect(page.locator("h1")).toHaveCount(1);
    });

  test("loads the place's index only once search has focus", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/data/search")) asked.push(new URL(r.url()).pathname);
    });
    await page.goto("/mn/");
    await page.waitForLoadState("networkidle");
    expect(asked).toEqual([]);
    await page.locator("#site-search").focus();
    await expect.poll(() => asked.sort()).toEqual(["/data/search.json", "/data/search/27.json"]);
  });

  test("national pages search the places only", async ({ page }) => {
    const asked: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/data/search")) asked.push(new URL(r.url()).pathname);
    });
    await page.goto("/compare/");
    await type(page, "minnesota");
    await expect(page.getByRole("group", { name: "Places", exact: true })).toBeVisible();
    await expect(page.getByRole("group", { name: "Agencies", exact: true })).toHaveCount(0);
    expect(asked).toEqual(["/data/search.json"]);
  });

  test("ranks exact and leading matches first, and searches every payee", async ({ page }) => {
    await page.goto("/mn/");
    await type(page, "Hennepin County");
    // The exact match's group comes first, and the match leads it.
    const first = page.locator("#site-results [role=group]").first();
    await expect(first).toHaveAttribute("aria-label", "Local governments");
    await expect(first.getByRole("option").first()).toContainText("Hennepin County");
    const every = page.getByRole("option", { name: /Search every payee in Minnesota/ });
    await expect(every).toHaveAttribute("href", "/mn/agencies/payees/?q=Hennepin%20County");
  });

  test("arrows and Enter go to a result; the count is announced", async ({ page }) => {
    await page.goto("/tx/");
    await type(page, "harris county");
    await expect(page.locator("#site-results-count")).toHaveText(
      /^\d+ results?: .*Local governments/,
    );
    const input = page.locator("#site-search");
    const first = await page.locator("#site-results [role=option]").first().getAttribute("href");
    await page.keyboard.press("ArrowDown");
    await expect(input).toHaveAttribute("aria-activedescendant", "r-0");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(new RegExp(`${first}$`));
  });
});

for (const width of [390, 1280])
  test.describe(`open search results at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [path, text] of [
      ["/mn/", "department"],
      ["/mo/kansas-city/", "snow"],
    ] as const)
      test(`${path} "${text}" passes axe`, async ({ page }) => {
        await page.goto(path);
        await type(page, text);
        await expect(page.locator("#site-results [role=group]").nth(1)).toBeVisible();
        expect(await axeProblems(page)).toEqual([]);
      });
  });
