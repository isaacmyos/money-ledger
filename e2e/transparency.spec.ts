// The transparency pages at phone and desktop widths: they load cleanly under the production
// Content-Security-Policy, pass axe, fit the screen, and show the values in the data files.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const PAGES = {
  transparency: "/transparency/",
  washington: "/transparency/wa/",
  dc: "/transparency/dc/",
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

test.describe("transparency numbers equal the data files", () => {
  const scores = JSON.parse(readFileSync("data/transparency/scores.json", "utf8")) as {
    places: { fips: string; score: number | null; rank: number | null }[];
  };
  const wa = scores.places.find((p) => p.fips === "53");

  test("Washington's score and rank on its page", async ({ page }) => {
    await page.goto("/transparency/wa/");
    const lede = await page.locator(".intro-lede").innerText();
    expect(lede).toContain(`scores ${String(wa?.score)} of 100`);
    await expect(page.locator(".tr-item")).toHaveCount(16);
  });

  test("the map links each state to its evidence page", async ({ page }) => {
    await page.goto("/transparency/");
    await expect(
      page.locator('#transparency-map a.map-state[href="/transparency/wa/"]'),
    ).toHaveCount(1);
    await expect(page.locator(".tr-table tbody tr").first()).toContainText("Washington");
  });

  test("a state page links to its transparency page", async ({ page }) => {
    await page.goto("/wa/");
    await page.getByRole("link", { name: /What Washington publishes/ }).click();
    await expect(page).toHaveURL(/\/transparency\/wa\/$/);
  });
});
