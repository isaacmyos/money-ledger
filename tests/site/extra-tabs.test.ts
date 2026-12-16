// The data-gated tabs (docs/redesign-2026-12.md step 10): Agencies & payees, Budget, Workforce
// and Pensions & debt appear exactly where a file is, keep their dataset's own year labels, never
// name an individual, never compare an incomplete checkbook year, never annualize March payroll,
// carry a publisher's license, and make the Overview's cards and notes follow the data.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { isBienniumOnly } from "../../schema/budgets.ts";
import { INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import type { PlaceFile } from "../../schema/types.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { extras } from "../../site/pages/extras-data.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { renderSite, type RenderedPage } from "../../site/pages/site.ts";
import { placeScopes, tabsFor } from "../../site/pages/tabs.ts";
import { money } from "../../site/ui/format.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: Map<string, string>;

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  pages = new Map(
    renderSite(data, deriveIndex(data.places)).map((p: RenderedPage) => [p.path, p.html]),
  );
}, 90_000);

const places = (): PlaceFile[] => data.places.filter((f) => f.place.kind !== "federal");
const text = (html: string): string =>
  html
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ");

describe("the tabs follow the files", () => {
  it("show Workforce and Pensions only where a file has data; Agencies & payees and Budget always (gap-tabs.ts)", () => {
    let seen = { agencies: 0, workforce: 0, budget: 0, pensions: 0 };
    for (const f of places()) {
      const x = extras(data, f);
      for (const scope of placeScopes(f)) {
        const tabs = tabsFor(data, f, scope);
        const keys = tabs.map((t) => t.key);
        // Every place has both; without data they say why (tests/site/gap-tabs.test.ts).
        expect(keys.includes("agencies"), f.place.slug).toBe(true);
        expect(keys.includes("budget"), f.place.slug).toBe(true);
        expect(keys.includes("workforce"), `${f.place.slug} ${scope}`).toBe(
          x.workforceFor(scope) !== null,
        );
        const debt = tabs.find((t) => t.key === "debt");
        if (debt !== undefined)
          expect(debt.label, `${f.place.slug} ${scope}`).toBe(
            x.pensionsFor(scope) === null ? "Debt" : "Pensions & debt",
          );
        for (const t of tabs) expect(pages.has(t.path), `/${t.path}/`).toBe(true);
        seen = {
          agencies: seen.agencies + Number(x.checkbook !== null),
          workforce: seen.workforce + Number(keys.includes("workforce")),
          budget: seen.budget + Number(x.budgets.length > 0),
          pensions: seen.pensions + Number(debt?.label === "Pensions & debt"),
        };
      }
    }
    // Every file in data/ lights up its tab: none is named in the code.
    expect(seen.agencies).toBeGreaterThanOrEqual(data.extras?.checkbooks.size ?? 0);
    expect(seen.budget).toBeGreaterThanOrEqual(data.extras?.budgets.size ?? 0);
    expect(seen.workforce).toBeGreaterThan(100);
    expect(seen.pensions).toBeGreaterThan(50);
  });
});

describe("Agencies & payees", () => {
  it("names only the file's organizations, and people only as one total", () => {
    for (const [id, file] of data.extras?.checkbooks ?? []) {
      const place = places().find((p) => p.place.id === id);
      if (place === undefined) continue;
      const html = pages.get(`${place.place.slug}/agencies`) ?? "";
      const y = file.years.find((x) => x.fiscalYear === file.coverage.latestCompleteYear);
      if (y === undefined || !("rows" in y.payees)) continue;
      const table = html.slice(
        html.indexOf('id="payee-table"'),
        html.indexOf("</table>", html.indexOf('id="payee-table"')),
      );
      // Rows past the first 25 are folded under "Show all" (class st-x), still in the page.
      // A name links to its payee page or its row in the table of every payee (pages/payees.ts).
      const rowName = /<tr(?: class="st-x")?><th scope="row">(?:<a [^>]*>)?([^<]*)/g;
      const shown = [...table.matchAll(rowName)].map((m) =>
        // A name the source cut off is shown with an ellipsis (site/pages/shortened.ts).
        text(m[1] ?? "")
          .trim()
          .replace(/…$/, ""),
      );
      const allowed = new Set(y.payees.rows.map((r) => text(r.name).replace(/ {2,}/g, " ").trim()));
      for (const name of shown) expect(allowed.has(name), `${id}: ${name}`).toBe(true);
      expect(new Set(shown).size, id).toBe(allowed.size);
      expect(html, id).toContain(INDIVIDUALS_LABEL);
    }
  });

  it("keeps the checkbook's own year label, and never compares a year still in progress", () => {
    for (const [id, file] of data.extras?.checkbooks ?? []) {
      const place = places().find((p) => p.place.id === id);
      if (place === undefined) continue;
      const html = text(pages.get(`${place.place.slug}/agencies`) ?? "");
      const y = file.years.find((x) => x.fiscalYear === file.coverage.latestCompleteYear);
      if (y === undefined) continue;
      expect(html, id).toContain(text(y.label));
      for (const open of file.years.filter((x) => !x.complete && x.fiscalYear > y.fiscalYear)) {
        expect(html, id).toContain(`${text(open.label)} so far`);
        expect(html, id).not.toContain(`Since fiscal ${open.fiscalYear}`);
      }
      // A different measure from Census, said on the page.
      expect(html, id).toContain("different measure from the Census figures");
    }
  });

  it("carries a publisher's license and attribution where the data has one (LICENSES.md)", () => {
    for (const [id, lic] of data.extras?.licenses ?? []) {
      const place = places().find((p) => p.place.id === id);
      if (place === undefined || !data.extras?.checkbooks.has(id)) continue;
      const html = pages.get(`${place.place.slug}/agencies`) ?? "";
      expect(html, id).toContain(`href="${lic.url}"`);
      expect(text(html), id).toContain(text(lic.attribution));
    }
  });
});

describe("Workforce", () => {
  it("says March payroll is one month, and never multiplies it out", () => {
    for (const f of places()) {
      const records = extras(data, f).workforceFor(placeScopes(f)[0] ?? "city_government");
      const r = records?.at(-1);
      if (r === undefined || r.totals.totalMarchPayroll.kind !== "value") continue;
      const html = pages.get(`${f.place.slug}/workforce`) ?? "";
      expect(html, f.place.slug).toContain("March payroll, a one-month figure");
      // With the place's own payroll file on top, Census's survey is the comparison section.
      if (extras(data, f).payrollFor(placeScopes(f)[0] ?? "city_government") === null)
        expect(html, f.place.slug).toContain(`Pay period ${r.payPeriod}`);
      else {
        expect(html, f.place.slug).toContain('id="pr-census"');
        expect(html, f.place.slug).toMatch(/How (the )?[A-Z][^<]* compares with (other|the) /);
        if (r.notes.length > 0) expect(html, f.place.slug).toContain(`Notes on ${r.payPeriod}`);
      }
      // Census's March payroll is never multiplied out. Where the place's own payroll file leads
      // the tab, its real annual wages can round to the same figure (Massachusetts: $10.9B), so
      // only Census's section is searched there.
      const hasPayroll =
        extras(data, f).payrollFor(placeScopes(f)[0] ?? "city_government") !== null;
      const census = hasPayroll ? html.slice(html.indexOf('id="pr-census"')) : html;
      if (hasPayroll) expect(census.length, f.place.slug).toBeLessThan(html.length);
      expect(census, f.place.slug).not.toContain(money(r.totals.totalMarchPayroll.amount * 12));
      // A place's own payroll file legitimately describes annual salaries; the rule is about Census's March figure.
      if (extras(data, f).payrollFor(placeScopes(f)[0] ?? "city_government") === null)
        expect(text(html), f.place.slug).not.toMatch(/annual (pay|payroll|salary)/i);
    }
  });
});

describe("Budget", () => {
  it("keeps the book's own cycle label and says a budget is a plan, never added to Census", () => {
    for (const f of places()) {
      const cycle = extras(data, f).budgets.at(-1);
      if (cycle === undefined) continue;
      const html = text(pages.get(`${f.place.slug}/budget`) ?? "");
      expect(html, f.place.slug).toContain(text(cycle.cycleLabel));
      expect(html, f.place.slug).toContain("A budget is a plan");
      expect(html, f.place.slug).toContain("never added or divided");
    }
  });
});

describe("Budget, biennium-only (Wyoming, North Dakota, Oregon)", () => {
  it("shows two-year totals labeled as such, says why, and never a fiscal-year figure", () => {
    let seen = 0;
    for (const f of places()) {
      const cycle = extras(data, f).budgets.at(-1);
      if (cycle === undefined || !isBienniumOnly(cycle)) continue;
      seen++;
      const raw = pages.get(`${f.place.slug}/budget`) ?? "";
      const html = text(raw);
      const span = `${cycle.biennium.label.replace("-", "–")} biennium`;
      expect(html, f.place.slug).toContain(text(cycle.cycleLabel));
      expect(html, f.place.slug).toContain(
        "budgets for two years at a time and prints no single-year figure",
      );
      expect(raw, f.place.slug).toContain(`aria-label="Budget, ${span}, two-year totals"`);
      // Every tile says it is a two-year total.
      const subs = [...raw.matchAll(/<p class="kpi-sub">([^<]*)<\/p>/g)].map((m) => m[1]);
      expect(subs.length, f.place.slug).toBeGreaterThan(0);
      // The one exception: a biennium the Legislature hasn't adopted yet shows the honest "Not
      // adopted yet" tile, as fiscal-year places do.
      const adoptedYet = cycle.biennium.snapshots.some((s) => s.stage === "adopted");
      for (const sub of subs) {
        if (!adoptedYet && sub?.startsWith("Not adopted yet")) continue;
        expect(sub).toBe(`${span}, two-year total`.replace(/^\w/, (m) => m.toUpperCase()));
      }
      // No figure is labeled with one fiscal year, and nothing is per year.
      expect(raw, f.place.slug).not.toMatch(
        /(Spending|Revenue|Adopted|Proposed)[^"<]*, fiscal \d{4}/,
      );
      expect(html, f.place.slug).not.toMatch(/per year|a year\b|annual(ly)? (total|figure)/i);
      // The two-year spending totals the data holds are on the page, as printed.
      for (const s of cycle.biennium.snapshots)
        for (const t of s.totals.filter((x) => x.measure === "spending"))
          expect(raw, `${f.place.slug} ${s.id}`).toContain(money(t.value.amount));
      expect(html).toContain("A budget is a plan");
      expect(html).toContain("never added or divided");
      expect(html).toContain("Timeline");
      expect(html).toContain("The books");
    }
    // Wyoming at least.
    expect(seen).toBeGreaterThanOrEqual(1);
  });
});

describe("the Overview follows the data (lead's note)", () => {
  it("drops 'Who was paid' and links Agencies & payees where there is a checkbook", () => {
    for (const f of places()) {
      const x = extras(data, f);
      const html = pages.get(f.place.slug) ?? "";
      if (x.checkbook !== null) {
        expect(text(html), f.place.slug).not.toContain("Who was paid: Census counts spending");
        expect(html, f.place.slug).toContain(`href="/${f.place.slug}/agencies/"`);
      } else expect(text(html), f.place.slug).toContain("Who was paid: Census counts spending");
      const latest = x.budgets.at(-1);
      if (latest !== undefined && !isBienniumOnly(latest))
        expect(html, f.place.slug).toMatch(
          /class="eyebrow">[^<]*<span class="dot"[^>]*><\/span>Budget|<\/span>Budget</,
        );
      // A biennium-only budget has no fiscal-year figure for the card: no card, and the note
      // still links the two-year budget.
      if (latest !== undefined && isBienniumOnly(latest)) {
        expect(html, f.place.slug).not.toMatch(/<\/span>Budget<\/span><b>/);
        expect(text(html), f.place.slug).toContain("the latest two-year budget is on Budget");
      }
    }
  });
});
