// The redesign's tabs (docs/redesign-2026-12.md §4.1, step 6): every tab tabsFor() lists is a
// page, no tab is empty, tabs without data are absent, and the household calculator adds up.
import { beforeAll, describe, expect, it } from "vitest";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { placeScopes, tabsFor } from "../../site/pages/tabs.ts";
import { siteData, sitePages, type SitePages } from "./site-pages.ts";

let data: SiteData;
let pages: SitePages;

beforeAll(async () => {
  data = await siteData();
  // Every page, read from disk one at a time (site-pages.ts).
  pages = await sitePages("site");
}, 300_000);

const placesOf = (kind?: string): PlaceFile[] =>
  data.places.filter(
    (f) => f.place.kind !== "federal" && (kind === undefined || f.place.kind === kind),
  );

describe("tabs", () => {
  it("are pages, each with at least one figure or notice, and the current one marked", () => {
    let checked = 0;
    for (const f of placesOf())
      for (const scope of placeScopes(f))
        for (const tab of tabsFor(data, f, scope)) {
          const html = pages.get(tab.path);
          expect(html, `/${tab.path}/`).toBeDefined();
          if (html === undefined) continue;
          expect(html, `/${tab.path}/`).toMatch(
            /class="fig[ "]|class="notice|class="note"|class="af-|class="gap"/,
          );
          expect(html, `/${tab.path}/`).toContain(`<a href="/${tab.path}/" aria-current="page">`);
          checked += 1;
        }
    expect(checked).toBeGreaterThan(900);
  });

  it("come in the spec's order, Overview first and Sources last", () => {
    const mn = data.places.find((f) => f.place.slug === "mn") as PlaceFile;
    const keys = tabsFor(data, mn, "state_government").map((t) => t.key);
    expect(keys[0]).toBe("overview");
    expect(keys.at(-1)).toBe("sources");
    const order = [
      "overview",
      "revenue",
      "spending",
      "budget",
      "agencies",
      "workforce",
      "debt",
      "federal-money",
      "audits",
      "transparency",
      "cities",
      "local",
      "sources",
    ];
    expect(keys).toEqual(order.filter((k) => keys.includes(k as never)));
  });

  it("are absent without their data: no Cities for DC, no Transparency or Cities for a city", () => {
    const dc = data.places.find((f) => f.place.slug === "dc") as PlaceFile;
    expect(tabsFor(data, dc, "state_and_local").map((t) => t.key)).not.toContain("cities");
    for (const city of placesOf("city")) {
      const keys = tabsFor(data, city, "city_government").map((t) => t.key);
      expect(keys, city.place.slug).not.toContain("transparency");
      expect(keys, city.place.slug).not.toContain("cities");
    }
  });

  it("point the state-and-local scope to its own pages where they exist", () => {
    const mn = data.places.find((f) => f.place.slug === "mn") as PlaceFile;
    const hrefs = tabsFor(data, mn, "state_and_local").map((t) => t.path);
    expect(hrefs).toContain("mn/state-and-local/spending");
    expect(hrefs).toContain("mn/federal-money");
    expect(hrefs).toContain("mn/sources");
  });

  // Reads every page from disk: about 3 s alone, longer beside other site test files.
  it("never say 'coming soon'", () => {
    for (const [path, html] of pages.entries())
      expect(html.toLowerCase(), path).not.toContain("coming soon");
  }, 60_000);
});

describe("the household calculator", () => {
  const perPerson = (html: string): number[] =>
    [...html.matchAll(/<span class="row-val" data-per-person="([\d.]+)">/g)].map((m) =>
      Number(m[1]),
    );

  it("starts at the headline per-resident figure, and its rows add up to it", () => {
    let checked = 0;
    for (const f of placesOf()) {
      const [scope] = placeScopes(f);
      if (scope === undefined) continue;
      const html = pages.get(f.place.slug) ?? "";
      const form = /<form class="calc js-only"[^>]*data-per-person="([\d.]+)"/.exec(html);
      const latest = f.records
        .filter((r) => r.scope === scope && r.spending.total.kind === "value")
        .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
      if (latest === undefined || latest.spending.total.kind !== "value") continue;
      const people = f.place.population[String(latest.fiscalYear)];
      if (people === undefined) {
        expect(form, f.place.slug).toBeNull();
        continue;
      }
      expect(Number(form?.[1]), f.place.slug).toBeCloseTo(latest.spending.total.amount / people, 6);
      // Rows times one sum to the total, when every category is a reported, non-negative value.
      const parts = Object.values(latest.spending.byFunction);
      if (parts.every((a) => (a.kind === "value" ? a.amount >= 0 : a.kind !== "not_reported"))) {
        const rows = perPerson(html.slice(html.indexOf('id="where-it-goes"')));
        const sum = rows.reduce((s, n) => s + n, 0);
        expect(sum, f.place.slug).toBeCloseTo(Number(form?.[1]), 0);
        // And times four, rounded per row, within a dollar a row.
        const four = rows.reduce((s, n) => s + Math.round(n * 4), 0);
        expect(
          Math.abs(four - Math.round(Number(form?.[1]) * 4)),
          f.place.slug,
        ).toBeLessThanOrEqual(rows.length);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("is hidden without JavaScript, where the rows say per resident", () => {
    const html = pages.get("mn") ?? "";
    expect(html).toContain('<form class="calc js-only"');
    expect(html).toContain("Per resident unless it says total");
  });
});

describe("the place's data file", () => {
  it("is what the Sources tab links to", () => {
    expect(pages.get("mn/sources")).toContain('href="/data/places/27.json"');
  });
});

describe("the Sources tab's list of sources (docs/source-dates.md)", () => {
  const visible = (html: string) =>
    html
      .replace(/<script[\s\S]*?<\/script>|<svg[\s\S]*?<\/svg>/g, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ");
  it("lists every source with the publisher's date and ours in words, and its links", () => {
    for (const slug of ["mn", "il/chicago", "tx/houston"]) {
      const html = pages.get(`${slug}/sources`) ?? "";
      expect(html, slug).toContain('id="source-list"');
      const table = html.slice(
        html.indexOf('id="source-list"'),
        html.indexOf("</table>", html.indexOf('id="source-list"')),
      );
      const t = visible(table);
      expect(t, slug).toContain("Updated by publisher");
      expect(t, slug).toMatch(
        /(January|February|March|April|May|June|July|August|September|October|November|December)[\s\u00A0]\d{1,2}, \d{4}/,
      );
      expect(t, slug).not.toMatch(/\b\d{4}-\d{2}-\d{2}\b/);
      expect(table, slug).toContain("View source page");
    }
  });
});
