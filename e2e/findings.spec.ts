// "What auditors found" at phone and desktop widths: a state's and a city's findings pages and the
// national view load cleanly under the production Content-Security-Policy, pass axe, fit the
// screen, show the numbers in data/findings, and filter and sort without JavaScript.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { FindingsSummary, PlaceFindings } from "../schema/findings.ts";
import { byProgram, programNames } from "../site/pages/findings-words.ts";

const PAGES = {
  "Montana's findings": "/mt/audit-findings/",
  "Montana's findings, filtered": "/mt/audit-findings/#material-weakness",
  "Minneapolis's findings": "/mn/minneapolis/audit-findings/",
  "the national view": "/audit-findings/",
  "a city page with no findings": "/az/phoenix/",
} as const;

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const montana = read<PlaceFindings>("data/findings/30.json");
const minneapolis = read<PlaceFindings>("data/findings/2743000.json");
const summary = read<FindingsSummary>("data/findings/summary.json");

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

for (const width of [390, 1280]) {
  test.describe(`findings at ${width}px`, () => {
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

test.describe("findings numbers equal the data files", () => {
  test("Montana's page lists every finding of both audits, with their counts", async ({ page }) => {
    await page.goto("/mt/audit-findings/");
    const all = montana.audits.flatMap((a) => a.findings);
    await expect(page.locator(".af-item")).toHaveCount(all.length);
    const summarized = all.filter((f) => f.summary !== null).length;
    await expect(page.locator(".af-summary")).toHaveCount(summarized);
    await expect(page.locator(".af-origin")).toHaveCount(summarized);
    await expect(page.locator(".af-note")).toHaveCount(1);
    await expect(page.locator("body")).not.toContainText("AI-written");
    await expect(page.locator(".af-receipt")).toHaveCount(all.length);
    for (const a of montana.audits) {
      const stats = page.locator(`#audit-${a.auditYear} .af-stats .fig`);
      await expect(stats).toHaveText([
        a.counts.findings.toLocaleString("en-US"),
        a.counts.materialWeaknesses.toLocaleString("en-US"),
        a.counts.repeatFindings.toLocaleString("en-US"),
      ]);
    }
    await expect(page.locator("h2", { hasText: "Fiscal 2024 and 2025 audit" })).toBeVisible();
  });

  // The redesign moved the findings section into the Audits tab (§4.1); the Overview keeps a
  // link card with the latest audit's count.
  test("Minneapolis's Overview card shows the latest audit's count and opens the Audits tab", async ({
    page,
  }) => {
    await page.goto("/mn/minneapolis/");
    const latest = minneapolis.audits[0];
    if (latest === undefined) throw new Error("no audit");
    const card = page.locator("a.lk", { hasText: "What auditors found" });
    await expect(card).toContainText(`${latest.counts.findings} finding`);
    await card.click();
    await expect(page).toHaveURL(/\/mn\/minneapolis\/audit-findings\/$/);
    await expect(page.locator('.tabs a[aria-current="page"]')).toHaveText("Audits");
  });

  test("the national view sorts by material weaknesses, largest first", async ({ page }) => {
    await page.goto("/audit-findings/");
    const states = summary.places.filter((p) => p.placeKind === "state" && p.latest !== null);
    const top = [...states].sort(
      (a, b) =>
        (b.latest?.counts.materialWeaknesses ?? 0) - (a.latest?.counts.materialWeaknesses ?? 0) ||
        (a.name < b.name ? -1 : 1),
    )[0];
    const table = page.locator("#state-findings");
    await expect(table.locator("tbody:visible tr").first()).toContainText("Alabama");
    await table.locator("label", { hasText: "Material weaknesses" }).click();
    const first = table.locator("tbody:visible tr").first();
    await expect(first).toContainText(top?.name ?? "");
    await expect(first.locator("td").nth(1)).toHaveText(
      String(top?.latest?.counts.materialWeaknesses),
    );
  });

  test("the auditor's text opens by keyboard, with the full report", async ({ page }) => {
    await page.goto("/mn/minneapolis/audit-findings/");
    const button = page.getByRole("button", { name: "Read the auditor's text" }).first();
    await button.focus();
    await page.keyboard.press("Enter");
    const pop = page.locator(".pop:popover-open");
    await expect(pop).toBeVisible();
    await expect(pop.locator(".pop-link")).toHaveAttribute(
      "href",
      /^https:\/\/app\.fac\.gov\/dissemination\/report\/pdf\//,
    );
  });
});

test.describe("findings without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a type filter shows only that type", async ({ page }) => {
    await page.goto("/mt/audit-findings/#material-weakness");
    const latest = montana.audits[0];
    if (latest === undefined) throw new Error("no audit");
    // The page's own grouping: one group per program or cluster (QA states-b pattern 7).
    const all = byProgram(latest.findings, programNames(montana.audits));
    const withMw = all.filter((g) => g.findings.some((f) => f.types.materialWeakness));
    const groups = page.locator(`#audit-${latest.auditYear} .af-group:visible`);
    await expect(groups).toHaveCount(withMw.length);
    await groups.first().locator("summary").click();
    const shown = groups.first().locator(".af-item:visible");
    expect(await shown.count()).toBeGreaterThan(0);
    for (const item of await shown.all()) await expect(item).toHaveClass(/is-mw/);
    await page.getByRole("link", { name: "All", exact: true }).click();
    await expect(page.locator(`#audit-${latest.auditYear} .af-group:visible`)).toHaveCount(
      all.length,
    );
  });

  test("the national view sorts", async ({ page }) => {
    await page.goto("/audit-findings/");
    const table = page.locator("#city-findings");
    await table.locator("label", { hasText: "Findings" }).first().click();
    await expect(table.locator("tbody:visible")).toHaveClass("st-by-1");
  });
});
