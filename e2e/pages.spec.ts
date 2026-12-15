// The main pages at phone and desktop widths: they load without errors under the production
// Content-Security-Policy, pass axe (WCAG 2.2 AA), work by keyboard and without JavaScript, and
// show exactly the numbers in the data files.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { Amount, FinanceRecord, PlaceFile } from "../schema/types.ts";
import { money } from "../site/ui/format.ts";

const PAGES = {
  home: "/",
  minnesota: "/mn/",
  "minnesota state and local": "/mn/state-and-local/",
  "minnesota spending": "/mn/spending/",
  "minnesota sources": "/mn/sources/",
  "minnesota cities": "/mn/cities/",
  "minneapolis federal money": "/mn/minneapolis/federal-money/",
  "minnesota agencies and payees": "/mn/agencies/",
  "minnesota workforce": "/mn/workforce/",
  "minnesota pensions and debt": "/mn/debt/",
  "minneapolis budget": "/mn/minneapolis/budget/",
  // A biennium-only budget: two-year totals, no fiscal-year figure.
  "wyoming budget": "/wy/budget/",
  // No checkbook: the tab says why, with the official page (data/gaps.json).
  "texas agencies and payees, none published": "/tx/agencies/",
  california: "/ca/",
  dc: "/dc/",
  federal: "/federal/",
  compare: "/compare/ia-mn/",
  "compare picker": "/compare/?s=ca&s=tx&s=ny",
  minneapolis: "/mn/minneapolis/",
  places: "/places/",
  methods: "/methods/",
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
  test.describe(`at ${width}px`, () => {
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
        // Nothing wider than the screen.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("Minnesota's numbers equal the data file", () => {
  const file = JSON.parse(readFileSync("data/places/27.json", "utf8")) as PlaceFile;
  const latest = (scope: FinanceRecord["scope"]) =>
    file.records
      .filter((r) => r.scope === scope && r.spending.total.kind === "value")
      .sort((a, b) => b.fiscalYear - a.fiscalYear)[0] as FinanceRecord;
  const amount = (a: Amount) => (a.kind === "value" ? a.amount : NaN);

  for (const [path, scope] of [
    ["/mn/", "state_government"],
    ["/mn/state-and-local/", "state_and_local"],
  ] as const) {
    test(`${path}`, async ({ page }) => {
      await page.goto(path);
      const r = latest(scope);
      const people = file.place.population[String(r.fiscalYear)] as number;
      const total = amount(r.spending.total);
      // The hero (redesign §5): the total is the big number, per resident leads the sentence.
      await expect(page.locator(".hero .fig--hero-num")).toContainText(
        money(total).replace(/[KMBT]$/, ""),
      );
      await expect(page.locator(".hero-detail")).toContainText(money(total / people));
      await expect(page.locator("h1")).toContainText(money(total, { words: true }));
      await expect(page.locator(".hero-detail")).toContainText(
        money(amount(r.revenue.total), { words: true }),
      );
      // The exact figures, one tap away, match to the dollar.
      const exacts = await page.locator(".pop-exact").allTextContents();
      for (const a of [r.spending.total, r.revenue.total, r.debtOutstanding])
        expect(exacts).toContain(money(amount(a), { style: "exact" }));
      for (const a of Object.values(r.spending.byFunction))
        if (a.kind === "value" && a.amount > 0)
          expect(exacts.join("|")).toContain(money(a.amount, { style: "exact" }));
    });
  }
});

test.describe("interaction", () => {
  test("a number opens its exact value and source by keyboard", async ({ page }) => {
    await page.goto("/mn/");
    const first = page.locator(".rows .fig--tap").first();
    await first.focus();
    await page.keyboard.press("Enter");
    const pop = page.locator(".pop:popover-open");
    await expect(pop).toBeVisible();
    await expect(pop.locator(".pop-source .pop-link")).toHaveAttribute("href", /^https:\/\//);
    await page.keyboard.press("Escape");
    await expect(pop).toHaveCount(0);
  });

  test("the scope switch goes to state and local", async ({ page }) => {
    await page.goto("/mn/");
    await page.getByRole("link", { name: "State and local", exact: true }).click();
    await expect(page).toHaveURL(/\/mn\/state-and-local\/$/);
    await expect(page.locator(".switch [aria-current=page]")).toHaveText("State and local");
  });

  test("searching for one state goes straight to it", async ({ page }) => {
    await page.goto("/places/?q=minnesota");
    await expect(page).toHaveURL(/\/mn\/$/);
  });

  test("actual or adjusted dollars is one choice for every chart, and the page doesn't jump", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // The dollar charts moved to the tabs (redesign §4.2): the spending tab has the trend.
    await page.goto("/mn/spending/");
    const button = page.locator('.dollars button[data-show="actual"]').first();
    await button.scrollIntoViewIfNeeded();
    const before = (await button.boundingBox())?.y;
    await button.click();
    const views = await page
      .locator(".dollars")
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset["view"]));
    expect(new Set(views)).toEqual(new Set(["actual"]));
    expect(Math.abs(((await button.boundingBox())?.y ?? 0) - (before ?? 0))).toBeLessThanOrEqual(1);
  });

  // The Overview's other charts moved to the tabs, so the hero is its only view control; the
  // sync with dollar toggles is in ui.js for any page that has both.
  test("the hero's three views switch", async ({ page }) => {
    await page.goto("/mn/");
    const hero = page.locator(".hero");
    await expect(hero).toHaveAttribute("data-view", "per-person");
    await page.locator('.hero-seg [data-show="actual"]').click();
    await expect(hero).toHaveAttribute("data-view", "actual");
    await expect(page.locator(".hero .view--actual")).toBeVisible();
    await expect(page.locator(".hero .view--per-person")).toBeHidden();
    await page.locator('.hero-seg [data-show="per-person"]').click();
    await expect(hero).toHaveAttribute("data-view", "per-person");
    // Each view's chart summary names its own measure.
    await expect(page.locator(".hero .view--per-person .chart")).toHaveAttribute(
      "aria-label",
      /per resident/,
    );
  });

  test("reduced motion draws the hero chart without animation", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/mn/");
    const animation = await page
      .locator(".hero .view--per-person .drawn")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(animation).toBe("none");
  });

  test("the household calculator multiplies every row and the total", async ({ page }) => {
    await page.goto("/mn/");
    const total = page.locator("#hh-total");
    const before = await total.textContent();
    await page.locator("#hh").fill("4");
    const each = Number((before ?? "").replace(/[$,]/g, ""));
    await expect(total).toHaveText(`$${Math.round(each * 4).toLocaleString("en-US")}`);
    const cell = page
      .locator('#where-it-goes .row-val[data-per-person] [aria-hidden="true"]')
      .first();
    const per = Number(
      await page
        .locator("#where-it-goes .row-val[data-per-person]")
        .first()
        .getAttribute("data-per-person"),
    );
    await expect(cell).toHaveText(`$${Math.round(per * 4).toLocaleString("en-US")}`);
  });

  test("an old link to a section of the place page goes to its tab", async ({ page }) => {
    await page.goto("/mn/#debt");
    await expect(page).toHaveURL(/\/mn\/debt\/$/);
    await page.goto("/mn/state-and-local/#federal-money");
    await expect(page).toHaveURL(/\/mn\/federal-money\/$/);
  });

  test("the compare picker renders any pick", async ({ page }) => {
    await page.goto("/compare/?s=ca&s=tx&s=ny&scope=state_government");
    await expect(page.locator("h1")).toHaveText("California, Texas and New York compared");
    await expect(page.locator("#compare-result .cmpx-row")).not.toHaveCount(0);
    await expect(page.locator(".switch [aria-current=page]")).toHaveText("State government");
    // The map gives way to the result; the third picker shows its pick.
    await expect(page.locator("#pick-map")).toBeHidden();
    await expect(page.locator("#compare-form select").nth(2)).toHaveValue("ny");
  });

  test("clicking states on the compare map picks them", async ({ page }) => {
    await page.goto("/compare/");
    for (const fips of ["27", "55"])
      await page.locator(`#pick-map .map-state[data-fips="${fips}"]`).click();
    await expect(page.locator('#pick-map [aria-pressed="true"]')).toHaveCount(2);
    await expect(page.locator("#compare-form select").nth(1)).toHaveValue("wi");
    await page.locator('#pick-map .map-state[data-fips="55"]').press("Enter");
    await expect(page.locator("#compare-form select").nth(1)).toHaveValue("");
  });
});

test.describe("the federal tabs", () => {
  test("split the federal page, with the deficit and per person said plainly", async ({ page }) => {
    await page.goto("/federal/");
    const tabs = await page.locator("nav.tabs a").allTextContents();
    expect(tabs).toEqual(
      expect.arrayContaining([
        "Overview",
        "Where it comes from",
        "Where it goes",
        "Deficit & debt",
        "Money to states",
        "Sources",
      ]),
    );
    await expect(page.locator(".hero-detail")).toContainText(/per person/);
    await page.getByRole("link", { name: "Deficit & debt", exact: true }).click();
    await expect(page).toHaveURL(/\/federal\/debt\/$/);
    await expect(page.locator("h1")).toHaveText("Deficit and debt");
  });
});

test.describe("the tab bar on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("brings the current tab into view, and sticks under the scrolled header", async ({
    page,
  }) => {
    await page.goto("/mn/sources/");
    const current = page.locator('.tabs a[aria-current="page"]');
    await expect(current).toHaveText("Sources");
    await expect(current).toBeInViewport({ ratio: 1 });
    await page.mouse.wheel(0, 1500);
    await expect.poll(async () => (await page.locator(".tabs").boundingBox())?.y ?? -1).toBe(0);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("state pages, pre-rendered comparisons and drawers still work", async ({ page }) => {
    await page.goto("/mn/");
    await expect(page.locator(".hero .fig--hero-num")).toBeVisible();
    // The hero shows the per-person view, under its label, and only that view.
    await expect(page.locator(".hero .view--per-person")).toBeVisible();
    await expect(page.locator(".hero .view--actual")).toBeHidden();
    await expect(page.locator(".hero .views-label")).toHaveText(
      /Per resident, in fiscal\s\d{4} dollars/,
    );
    await expect(page.locator(".hero-seg")).toBeHidden();
    await page.locator('a[href="#spending-rest"]').click();
    await expect(page.locator("#spending-rest")).toBeVisible();
    // The compare page's popular pairs are pre-rendered pages.
    await page.goto("/compare/");
    await page.getByRole("link", { name: "Minnesota and Wisconsin" }).click();
    await expect(page.locator("#compare-result .cmpx-row").first()).toBeVisible();
  });
});
