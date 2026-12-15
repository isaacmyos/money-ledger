// The transparency pages at phone and desktop widths: they load cleanly under the production
// Content-Security-Policy, pass axe, fit the screen, and show the values in the data files. With
// scores unpublished (site/pages/transparency-publish.ts), no page shows a score.
import { readdirSync, readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PUBLISH_TRANSPARENCY_SCORES } from "../site/pages/transparency-publish.ts";

const PAGES = {
  transparency: "/transparency/",
  washington: "/wa/transparency/",
  dc: "/dc/transparency/",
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
  test.describe(`transparency at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } });
    for (const [name, path] of Object.entries(PAGES)) {
      test(`${name} loads cleanly, fits and passes axe`, async ({ page }) => {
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

// Every state's evidence page fits a phone: a long address in a note once pushed one 314 px wide
// (review I6), and only two pages were checked.
const STATE_CODES = readdirSync("data/transparency")
  .filter((f) => /^\d{2}\.json$/.test(f))
  .map((f) => f.slice(0, 2));

test.describe("every transparency page at 390px", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test("fits the screen", async ({ page }) => {
    await page.goto("/transparency/");
    const hrefs = await page
      .locator("#transparency-map a.map-state")
      .evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
    const paths = ["/transparency/", ...new Set(hrefs)];
    expect(paths.length).toBe(STATE_CODES.length + 1);
    const wide: string[] = [];
    for (const path of paths) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      if (overflow > 0) wide.push(`${path} +${overflow}px`);
    }
    expect(wide).toEqual([]);
  });
});

test.describe("transparency numbers equal the data files", () => {
  const scores = JSON.parse(readFileSync("data/transparency/scores.json", "utf8")) as {
    places: { fips: string; score: number | null; rank: number | null; known: number }[];
  };
  const wa = scores.places.find((p) => p.fips === "53");

  test("Washington's page: its score once published, its evidence either way", async ({ page }) => {
    await page.goto("/wa/transparency/");
    const lede = await page.locator(".intro-lede").innerText();
    if (PUBLISH_TRANSPARENCY_SCORES) expect(lede).toContain(`scores ${String(wa?.score)} of 100`);
    else {
      // "Could answer", never "found evidence for": a No is an answer, not a gap (QA states-c 3).
      expect(lede).toContain(
        wa?.known === 16
          ? "We could check all 16 criteria"
          : `We could check ${String(wa?.known)} of the 16 criteria`,
      );
      expect(lede).not.toContain("evidence for");
      await expect(page.locator("main")).not.toContainText(/of 100|ranked/);
    }
    await expect(page.locator(".tr-item")).toHaveCount(16);
  });

  test("the map links each state to its evidence page", async ({ page }) => {
    await page.goto("/transparency/");
    await expect(
      page.locator('#transparency-map a.map-state[href="/wa/transparency/"]'),
    ).toHaveCount(1);
    // Ranked: Washington first. Unpublished: name order, so Alabama first.
    await expect(page.locator(".tr-table tbody tr").first()).toContainText(
      PUBLISH_TRANSPARENCY_SCORES ? "Washington" : "Alabama",
    );
  });

  test("the criterion picker recolors the map and names each state's answer", async ({ page }) => {
    await page.goto("/transparency/");
    await expect(page.locator(".trx-sum-2")).toBeVisible();
    await page.locator("#trx-pick").selectOption("3");
    await expect(page.locator(".trx-sum-3")).toBeVisible();
    await expect(page.locator(".trx-sum-2")).toBeHidden();
    const label = await page
      .locator('#transparency-map a.map-state[href="/wa/transparency/"]')
      .getAttribute("aria-label");
    expect(label).toMatch(
      /^WA, Washington: (Current to the day|\d+ days? behind|Couldn't confirm)$/,
    );
  });

  test("a state page links to its transparency page", async ({ page }) => {
    await page.goto("/wa/");
    await page.getByRole("link", { name: /What Washington publishes/ }).click();
    await expect(page).toHaveURL(/\/wa\/transparency\/$/);
    await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText("Transparency");
  });

  // The evidence moved into the state's tabs (redesign D4); the old address redirects for good.
  test("the old address redirects permanently to the Transparency tab", async ({
    page,
    request,
  }) => {
    const response = await request.get("/transparency/wa/", { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(response.headers()["location"]).toBe("/wa/transparency/");
    await page.goto("/transparency/mn/");
    await expect(page).toHaveURL(/\/mn\/transparency\/$/);
  });
});
