import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Amount, FinanceRecord, PlaceFile } from "../../schema/types.ts";
import { SPENDING_FUNCTIONS, REVENUE_SOURCES } from "../../schema/types.ts";
import { validateIndex } from "../../schema/validate.ts";
import { loadSiteData } from "../../site/load.ts";
import { buckets } from "../../site/pages/buckets.ts";
import type { CompareData, CompareYear } from "../../site/pages/compare-data.ts";
import { parsePick, renderComparison } from "../../site/pages/compare-view.ts";
import { resolveReceipt, type SiteData } from "../../site/pages/data.ts";
import { deriveIndex } from "../../site/pages/index-data.ts";
import { renderPlace, renderScope, scopesOf } from "../../site/pages/place.ts";
import { renderSite, type RenderedPage } from "../../site/pages/site.ts";
import { money } from "../../site/ui/format.ts";
import { esc } from "../../site/ui/html.ts";
import { withPopovers } from "./popovers.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: RenderedPage[];

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  pages = renderSite(data, deriveIndex(data.places));
  // The whole site (about 1,300 pages since the redesign's tabs) renders here: give it time
  // on a busy runner.
}, 60_000);

/** A page by its address; for a place (or a place's state-and-local scope), all its tabs joined. */
const page = (path: string): string => {
  const found = pages.find((p) => p.path === path);
  if (found === undefined) throw new Error(`No page at /${path}/`);
  const isPlace =
    path === "federal" ||
    data.places.some(
      (f) =>
        f.place.kind !== "federal" &&
        (f.place.slug === path || `${f.place.slug}/state-and-local` === path),
    );
  return isPlace ? joinPlace(pages, path) : found.html;
};

/** The tabs of a place's pages, after its address (redesign §4.1). */
const TAB_KEYS = [
  "revenue",
  "spending",
  "agencies",
  "workforce",
  "debt",
  "federal-money",
  "audit-findings",
  "transparency",
  "cities",
  "budget",
  "sources",
  // The federal government's own tabs.
  "this-year",
  "states",
];

/**
 * A place's pages in one scope, joined: the Overview and every tab. The redesign moved the
 * sections of the old single place page into tabs, so what a test read on /mn/ it now reads
 * across /mn/, /mn/spending/, /mn/debt/ and the rest.
 */
function joinPlace(all: readonly { path: string; html: string }[], path: string): string {
  const slug = path.replace(/\/state-and-local$/, "");
  const scoped = new Set(["revenue", "spending", "workforce", "debt"]);
  const mine = (p: { path: string }) =>
    p.path === path ||
    TAB_KEYS.some(
      (k) =>
        p.path === `${scoped.has(k) ? path : slug}/${k}` ||
        (!scoped.has(k) && p.path === `${slug}/${k}`),
    );
  const found = all.filter(mine);
  if (found.length === 0) throw new Error(`No pages for /${path}/`);
  return found.map((p) => p.html).join("\n");
}

const place = (path: string): string => joinPlace(pages, path);

/** Visible text, without tags or SVG geometry. */
const text = (html: string): string =>
  html
    .replace(/<text class="tick"[^>]*>[^<]*<\/text>/g, "") // axis labels: $0 is a real scale value
    .replace(/<svg[\s\S]*?<\/svg>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'");

/** Any rendered dollar zero: "$0", "$0.00", "$0B"... but not "$0.42". */
const DOLLAR_ZERO = /\$0(?![.,]?\d)/;

describe("every page", () => {
  // Every page of the site (about 1,300 since the redesign's tabs): give it time on a busy runner.
  it("has one h1, no inline styles or scripts, and no broken values", { timeout: 60_000 }, () => {
    for (const p of pages) {
      expect(p.html.match(/<h1[\s>]/g)?.length, `/${p.path}/`).toBe(1);
      expect(p.html, `/${p.path}/`).not.toMatch(/\sstyle=|<script>|<script\s(?![^>]*src=)/);
      expect(text(p.html), `/${p.path}/`).not.toMatch(/\bNaN\b|\bundefined\b|\bnull\b|Infinity/);
    }
  });

  it("has a page for every state, scope, city and the main sections", () => {
    const paths = new Set(pages.map((p) => p.path));
    for (const f of data.places.filter((p) => p.place.kind !== "federal"))
      expect(paths.has(f.place.slug), f.place.slug).toBe(true);
    for (const path of ["", "places", "federal", "compare", "methods", "corrections", "glossary"])
      expect(paths.has(path), path).toBe(true);
  });
});

describe("Minnesota's page", () => {
  const mn = () => data.places.find((p) => p.place.slug === "mn") as PlaceFile;
  const latest = (scope: FinanceRecord["scope"]) =>
    mn()
      .records.filter((r) => r.scope === scope)
      .sort((a, b) => b.fiscalYear - a.fiscalYear)[0] as FinanceRecord;

  it("shows the totals and every category from the data file", () => {
    for (const [path, scope] of [
      ["mn", "state_government"],
      ["mn/state-and-local", "state_and_local"],
    ] as const) {
      const html = page(path);
      const r = latest(scope);
      const exact = (a: Amount) => (a.kind === "value" ? money(a.amount, { style: "exact" }) : "");
      expect(html).toContain(exact(r.spending.total));
      expect(html).toContain(exact(r.revenue.total));
      expect(html).toContain(exact(r.debtOutstanding));
      for (const f of SPENDING_FUNCTIONS) {
        const a = r.spending.byFunction[f];
        if (a.kind === "value" && a.amount > 0) expect(html, f).toContain(exact(a));
      }
      for (const s of REVENUE_SOURCES) {
        const a = r.revenue.bySource[s];
        if (a.kind === "value" && a.amount > 0) expect(html, s).toContain(exact(a));
      }
      const people = mn().place.population[String(r.fiscalYear)] as number;
      const each = (r.spending.total as { amount: number }).amount / people;
      expect(html).toContain(`>${money(each)}<`);
    }
  });

  it("links the two scopes to each other and to its cities", () => {
    expect(place("mn")).toContain('href="/mn/state-and-local/"');
    expect(place("mn/state-and-local")).toContain('href="/mn/">State government');
    expect(place("mn")).toContain('href="/mn/minneapolis/"');
  });
});

describe("missing is never zero", () => {
  it("DC has one page, for state and local, since it has no state government", () => {
    const dc = data.places.find((p) => p.place.slug === "dc") as PlaceFile;
    expect(scopesOf(dc)).toEqual(["state_and_local"]);
    // Its tabs all live under /dc/, with no state-and-local copies (redesign §4.1).
    const paths = renderPlace(data, dc).map((p) => p.path);
    expect(paths[0]).toBe("dc");
    expect(paths.some((p) => p.includes("state-and-local"))).toBe(false);
  });

  it("Columbus's debt, which Census's 2024 record leaves out, reads as not reported, not $0", () => {
    const all = text(place("oh/columbus"));
    const debt = all.slice(all.indexOf("Debt outstanding"));
    expect(debt).toContain("Census has no debt figure for this year.");
    expect(debt.slice(0, debt.indexOf("Census has no debt figure"))).not.toMatch(DOLLAR_ZERO);
  });

  it("DC's federal grants go to the District government, not a state government (review M3)", () => {
    expect(text(place("dc"))).toContain("To the District government");
    expect(text(place("dc"))).not.toMatch(/To the state government|grants to the state government/);
    expect(text(place("mn"))).toContain("To the state government");
  });

  it("an unreported year says so instead of showing $0", () => {
    const mn = data.places.find((p) => p.place.slug === "mn") as PlaceFile;
    const blank = (r: FinanceRecord): FinanceRecord => {
      const nr: Amount = { kind: "not_reported" };
      return {
        ...r,
        revenue: {
          total: nr,
          bySource: Object.fromEntries(
            REVENUE_SOURCES.map((k) => [k, nr]),
          ) as FinanceRecord["revenue"]["bySource"],
        },
        spending: {
          total: nr,
          byFunction: Object.fromEntries(
            SPENDING_FUNCTIONS.map((k) => [k, nr]),
          ) as FinanceRecord["spending"]["byFunction"],
        },
        debtOutstanding: nr,
      };
    };
    const records = mn.records.filter(
      (r) => r.scope === "state_government" && r.fiscalYear >= 2023,
    );
    const file: PlaceFile = {
      ...mn,
      place: { ...mn.place, id: "99", slug: "zz" },
      records: records.map((r) => (r.fiscalYear === 2024 ? blank(r) : r)),
    };
    const html = renderScope(data, file, "state_government");
    expect(text(html)).toContain("Not reported");
    expect(text(html)).not.toMatch(DOLLAR_ZERO);
  });
});

describe("fiscal years", () => {
  const plain = (path: string) => text(page(path)).replace(/\u00a0/g, " ");

  it("are named with their months on the first screen (review I8)", () => {
    // The hero's eyebrow (redesign §5.1): who, what, and the year with its months.
    expect(plain("tx")).toContain(
      "Texas · State government spending · Fiscal 2024, September 2023 to August 2024",
    );
    expect(plain("ny")).toContain("Fiscal 2024, April 2023 to March 2024");
    expect(plain("mn/minneapolis")).toContain("Fiscal 2023, January to December 2023");
    expect(plain("federal")).toContain("Fiscal 2026, October 2025 to September 2026");
  });

  it("name a city's Census survey year beside its fiscal year on the chips (review M11)", () => {
    expect(plain("mn/minneapolis")).toContain("Census survey 2024 (fiscal 2023) · spending");
    expect(plain("mn/minneapolis")).not.toMatch(/Census 2024 · spending/);
    expect(plain("mn")).toContain("Census 2024 · spending");
  });

  it("say when the states compared end their years in different months", () => {
    expect(plain("compare/nj-ny")).toContain(
      "Fiscal 2024 covers different months in each state: New Jersey, July 2023 to June 2024; New York, April 2023 to March 2024.",
    );
  });
});

describe("city pages (review M4)", () => {
  it("use city examples in revenue labels and name real zeros instead of listing $0", () => {
    const mpls = text(place("mn/minneapolis"));
    expect(mpls).toContain("Other taxes: hotel, utility, franchise and more");
    expect(mpls).not.toContain("tuition, tolls");
    expect(mpls).not.toContain("Other taxes: fuel, tobacco");
    expect(mpls).toMatch(/None recorded in fiscal\s2023: [^.]*Individual income taxes/);
    expect(mpls).not.toMatch(DOLLAR_ZERO);
    expect(text(place("mn"))).toContain(
      "Other taxes: fuel, tobacco, oil and gas, licenses and more",
    );
  });
});

describe("federal aid paid directly (lead, after review I5)", () => {
  it("names the Census line for what it is, with the pass-through explained on tap", () => {
    for (const path of ["mn", "mn/state-and-local", "ne/omaha"]) {
      expect(text(page(path)), path).toContain("Federal aid paid directly");
      expect(page(path), path).toContain('href="/glossary/#federal-aid-paid-directly"');
    }
    expect(text(page("glossary"))).toContain("Census counts it as aid from the state instead");
  });

  it("points to the federal awards where Census's zero meets awards to the city government", () => {
    for (const slug of ["ne/omaha", "ks/wichita", "al/huntsville", "de/wilmington"]) {
      const t = text(page(slug)).replace(/\u00a0/g, " ");
      expect(t, slug).toMatch(
        /Census records no\s+federal aid paid directly[\s\S]*?but USAspending shows federal awards to the city government in federal fiscal 2025: see\s+Federal money\s*\./,
      );
    }
    // Minneapolis has direct federal aid, and Mesa's is not reported rather than zero.
    for (const slug of ["mn/minneapolis", "az/mesa"])
      expect(text(page(slug)), slug).not.toContain("Census records no federal aid");
  });
});

describe("debt", () => {
  it("says city debt includes utility debt, which spending leaves out (review I4)", () => {
    for (const f of data.places.filter((p) => p.place.kind === "city")) {
      expect(text(page(f.place.slug)), f.place.slug).toContain(
        "Includes debt of any utilities and transit the city runs.",
      );
    }
    // Austin Energy and LADWP: Census shows both cities running water and electric utilities.
    for (const slug of ["tx/austin", "ca/los-angeles"])
      expect(text(page(slug))).toContain("part of this is utility or transit debt");
  });
});

describe("receipts", () => {
  it("link pages a browser can open, not POST-only or keyed APIs (review I2)", () => {
    for (const source of data.sources.values()) {
      expect(source.url, source.id).not.toMatch(/^https:\/\/api\.(usaspending|fac)\.gov\//);
    }
    expect([...data.sources.values()].find((s) => s.id === "fac-single-audit-city-ueis")?.url).toBe(
      "https://app.fac.gov/dissemination/search/",
    );
  });

  it("take items and note from the mapping table, and add the record's own note", () => {
    const table = data.mappings.get("census-general");
    const field = Object.keys(table ?? {})[0] as string;
    const sourceId = [...data.sources.keys()][0] as string;
    const r = resolveReceipt(data, field, {
      sourceId,
      items: [],
      mapping: "census-general",
      note: "Revised.",
    });
    expect(r?.ref.items).toEqual(table?.[field]?.items);
    expect(r?.ref.note?.endsWith("Revised.")).toBe(true);
  });
});

describe("the derived index", () => {
  it("validates, lists every place once, federal first", () => {
    const index = validateIndex(deriveIndex(data.places));
    expect(index).toHaveLength(data.places.length);
    expect(index[0]?.kind).toBe("federal");
    expect(new Set(index.map((e) => e.id)).size).toBe(index.length);
  });
});

describe("compare", () => {
  const year = (over: Partial<CompareYear>): CompareYear => ({
    year: 2024,
    label: "fiscal 2024",
    period: "July 2023 to June 2024",
    population: 1000,
    total: 10_000_000,
    revenue: 11_000_000,
    functions: Object.fromEntries(
      SPENDING_FUNCTIONS.map((f) => [f, 100_000]),
    ) as CompareYear["functions"],
    debt: 5_000_000,
    debtKind: "gross_outstanding",
    totalSource: null,
    revenueSource: null,
    functionSource: null,
    populationSource: null,
    ...over,
  });
  const fixture = (b: Partial<CompareYear>): CompareData => ({
    places: [
      { slug: "aa", name: "Alpha", scopes: { state_and_local: [year({})] } },
      { slug: "bb", name: "Beta", scopes: { state_and_local: [year(b)] } },
    ],
    sources: {},
  });
  const render = (d: CompareData) =>
    renderComparison(d, parsePick("?s=aa&s=bb", d), { scopeHref: () => "/compare/" });

  it("leaves out, by name, a function that doesn't apply to one place", () => {
    const html = render(fixture({ functions: { ...year({}).functions, fire: "na" } }));
    expect(text(html)).toMatch(/Not compared.*Fire protection/);
    expect(html).not.toContain(">Fire protection</h3>");
  });

  it("compares debt only when both are the same kind of debt", () => {
    expect(render(fixture({}))).toContain("Debt per resident");
    expect(render(fixture({ debtKind: "held_by_public" }))).not.toContain("Debt per resident");
  });

  it("refuses different years", () => {
    expect(text(render(fixture({ year: 2023 })))).toContain("No year in common");
  });

  it("doesn't overstate the state-and-local basis, and notes DC beside states (review M9)", () => {
    const pair = text(page("compare/dc-md"));
    expect(pair).not.toContain("it doesn't matter which level runs a service");
    expect(pair).toContain("utilities and transit are left out for everyone");
    expect(pair).toContain("The District of Columbia is one government serving a single city");
    expect(text(page("compare/ia-mn"))).not.toContain("The District of Columbia is one government");
  });

  it("ignores unknown states in the query", () => {
    const d = fixture({});
    expect(parsePick("?s=aa&s=zz&s=AA", d).slugs).toEqual(["aa"]);
  });
});

describe("map groups", () => {
  it("use round breaks, cover every value and read in plain words", () => {
    const values = [5100, 6400, 7900, 8800, 9100, 9900, 10400, 12500, 14000, 30000];
    const b = buckets(values, 5);
    expect(b.labels.length).toBe(b.breaks.length + 1);
    expect(b.breaks.every((x) => x % 100 === 0)).toBe(true);
    expect(b.labels[0]).toMatch(/^Under \$/);
    expect(b.labels.at(-1)).toMatch(/or more$/);
    for (const v of values) expect(b.of(v)).toBeLessThan(b.labels.length);
  });
});

describe("inflation", () => {
  it("trends default to fiscal 2024 dollars, with actual dollars beside them and labeled", () => {
    const html = place("mn");
    expect(html).toContain('data-view="adjusted"');
    expect(html).toContain("Adjusted for inflation, in fiscal 2024 dollars.");
    expect(html).toContain("In each year&#39;s dollars, as reported.");
    expect(html).toContain("BLS 2026 · prices");
  });

  it("headline changes are after inflation, like the chart, with actual dollars on tap (review I1)", () => {
    // Minnesota's state government, per resident: $10,476.89 in fiscal 2024 against $9,726.88 in
    // fiscal 2023, which is $10,047.72 in fiscal 2024 dollars (the chart's table): +4.3%, not +7.7%.
    // The hero's sentence says it is per resident and after inflation once, around both changes
    // (redesign §5.1); the actual-dollar change is on tap.
    const answer = text(
      withPopovers(
        place("mn").split('<div class="hero-body">')[1]?.split('<div class="hero-chart">')[0] ?? "",
        place("mn"),
      ),
    )
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ");
    expect(answer).toContain("That's $10,477 $10,477 per resident , show exact figure");
    expect(answer).toContain(
      "per resident, 4.3% more than fiscal 2023 , show the change in actual dollars",
    );
    expect(answer).toContain("and 26% more than fiscal 2012, after inflation.");
    expect(answer).toContain(
      "In actual dollars, 7.7% more than fiscal 2023: $9,726.88 then, $10,476.89 now.",
    );
    expect(answer).toContain("the earlier figure is $10,048 in fiscal 2024 dollars");
  });

  it("show adjusted figures to the dollar, without false cents on billions (review M2)", () => {
    const adjusted = (path: string) =>
      [...page(path).matchAll(/data-view="adjusted"[\s\S]*?<\/table>/g)].map((m) => m[0]).join("");
    for (const path of ["federal", "mn"]) {
      expect(adjusted(path)).not.toBe("");
      expect(adjusted(path), path).not.toMatch(/\$\d{1,3}(,\d{3})+\.\d\d/);
    }
    // Actual dollars stay exact, as reported.
    expect(page("federal")).toContain("$6,134,432,040,451");
  });

  it("every change on every page says whether it is after or before inflation", () => {
    for (const p of pages) {
      for (const m of p.html.matchAll(/<p class="compare">([\s\S]*?)<\/p>/g)) {
        expect(text(m[1] ?? ""), `/${p.path}/`).toMatch(/(after|before) inflation/);
      }
    }
  });

  it("say which month BLS never published when a year shown includes it", () => {
    expect(text(page("federal"))).toContain("published no price index for October 2025");
  });
});

describe("design review, December 2026", () => {
  it("names each compare chip by what it sources", () => {
    const html = page("compare/mn-wi");
    const chips = [
      ...html.matchAll(/<button type="button" class="chip"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/g),
    ].map((m) => m[1]);
    expect(chips.length).toBeGreaterThan(1);
    expect(new Set(chips).size).toBe(chips.length);
    expect(chips).toContain("Census 2024 · population");
  });

  it("lists only related pairs under a comparison, and a few suggestions on the landing page", () => {
    const pair = text(page("compare/mn-wi"));
    expect(pair).toContain("Iowa and Minnesota");
    expect(pair).not.toContain("Alabama and Florida");
    // The landing page leads with the pickers and the map, not a wall of every pair.
    const landing = page("compare");
    expect(landing).toContain('id="pick-map"');
    expect(text(landing)).toContain("California and Texas");
    expect(text(landing)).not.toContain("Alabama and Florida");
  });

  it("says each row of a comparison is shaded on its own scale", () => {
    expect(text(page("compare/mn-wi"))).toContain(
      "Shading runs from each row's smallest to its largest",
    );
  });

  it("uses one set of names for Treasury's functions on the federal page", async () => {
    const { federalFunctionLabel } = await import("../../site/pages/labels.ts");
    expect(federalFunctionLabel("Social Security")).toBe("Social Security");
    expect(federalFunctionLabel("Net Interest")).toBe("Interest on the debt, net");
    expect(federalFunctionLabel("Some New Line")).toBe("Some new line");
    expect(text(page("federal"))).not.toContain("Social security");
  });

  it("explains a missing price month once, in the prices receipt, not in every chart", () => {
    const html = page("federal");
    const long = html.match(/so that fiscal year's prices average its other eleven months/g) ?? [];
    const charts = html.match(/class="block chart-figure"/g) ?? [];
    // In each prices receipt only (one per adjusted/actual pair), never in a chart's description.
    expect(long.length).toBeLessThan(charts.length);
    expect(html).not.toMatch(/<p class="block-sub">[^<]*other eleven months/);
  });

  it("shows a Go deeper card only where a sister site exists", async () => {
    const { DEEP_LINKS } = await import("../../site/pages/deep-links.ts");
    for (const [path, href] of [
      ["mn", "https://minnesota-money-ledger.vercel.app/"],
      ["mn/state-and-local", "https://minnesota-money-ledger.vercel.app/"],
      ["mn/minneapolis", "https://minneapolis-money-ledger.vercel.app/"],
    ] as const) {
      // A wide "Go deeper" link card on the Overview (redesign §5.5).
      expect(page(path), path).toContain(`<a class="card lk lk--wide" href="${href}">`);
    }
    expect(place("wi")).not.toContain("go-deeper");
    // Every entry points at a real place.
    for (const id of Object.keys(DEEP_LINKS))
      expect(
        data.places.some((p) => p.place.id === id),
        id,
      ).toBe(true);
  });

  it("says 'tied for' when a rank is shared, as the ranked table's '=' does", async () => {
    const { rankWords } = await import("../../site/pages/transparency-words.ts");
    expect(rankWords(5, [{ rank: 5 }, { rank: 5 }, { rank: 7 }])).toBe("tied for 5th");
    expect(rankWords(7, [{ rank: 5 }, { rank: 5 }, { rank: 7 }])).toBe("7th");
  });

  it("defines single audit in the glossary", () => {
    expect(page("glossary")).toContain('id="single-audit"');
  });

  it("left-aligns the methods page's table of words", () => {
    expect(page("methods")).toContain('class="chart-table chart-table--text"');
  });

  it("says when contracts are most of a place's federal awards", async () => {
    const { contractsNote } = await import("../../site/pages/place.ts");
    expect(contractsNote({ contracts: 12_681_537_973, total: 12_831_164_593 })).toContain(
      "Contracts, which pay for work federal agencies buy here, are 99% of this",
    );
    expect(contractsNote({ contracts: 997, total: 1000 })).toContain("over 99%");
    expect(contractsNote({ contracts: 400, total: 1000 })).toBe("");
    expect(text(place("al/huntsville"))).toContain("isn't money residents receive");
  });

  it("names every price download in the prices receipt, not only the latest", () => {
    const html = place("mn");
    const ids = data.cpi?.sourceIds ?? [];
    expect(ids.length).toBeGreaterThan(0);
    if (ids.length > 1) expect(html).toContain("Earlier months come from the same series:");
    // Every download but the last (which the chip opens) is named by its own dataset line, read
    // from data/sources/prices.json, so a new download range never breaks this test (review I10).
    for (const id of ids.slice(0, -1)) {
      const dataset = data.sources.get(id)?.dataset;
      expect(dataset, id).toBeDefined();
      expect(html).toContain(esc(dataset ?? ""));
    }
  });
});

describe("records Census mostly estimated (review B2, I1)", () => {
  const estimated = () =>
    data.places.flatMap((f) =>
      f.records.filter((r) => r.imputedShare?.mostlyEstimated === true).map((r) => ({ f, r })),
    );
  const latestOf = (f: PlaceFile, scope: FinanceRecord["scope"]) =>
    f.records
      .filter((r) => r.scope === scope && r.spending.total.kind === "value")
      .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
  /** The hero's text: the first screen's eyebrow, figure, headline, caveat and sentence. */
  const header = (path: string): string => {
    const html = page(path);
    return html.slice(
      html.indexOf('<div class="hero-body">'),
      html.indexOf('<div class="hero-chart">'),
    );
  };

  it("exist in the data, as the data fixer's flag", () => {
    expect(estimated().length).toBeGreaterThan(0);
  });

  it("say so next to the headline, with a glossary link, on every page that leads with one", () => {
    let pagesChecked = 0;
    for (const f of data.places) {
      const scope = f.place.kind === "city" ? "city_government" : null;
      if (scope === null) continue;
      const latest = latestOf(f, scope);
      if (latest?.imputedShare?.mostlyEstimated !== true) continue;
      pagesChecked += 1;
      const head = header(f.place.slug);
      expect(text(head), f.place.slug).toMatch(
        /Census estimated most of these figures, because it had no survey response from the city/,
      );
      expect(head, f.place.slug).toContain('href="/glossary/#census-estimate"');
      // The headline names the estimate, and nothing leads with "spent the most on".
      expect(text(head), f.place.slug).toMatch(/Census estimates [^.]* spent/);
      expect(text(head), f.place.slug).not.toMatch(/the most on|mostly on/);
    }
    expect(pagesChecked).toBeGreaterThan(0);
  });

  it("never lead with a change from or to an estimated year", () => {
    for (const f of data.places) {
      if (f.place.kind !== "city") continue;
      const latest = latestOf(f, "city_government");
      if (latest === undefined) continue;
      const before = f.records.find(
        (r) => r.scope === "city_government" && r.fiscalYear === latest.fiscalYear - 1,
      );
      const involved =
        latest.imputedShare?.mostlyEstimated === true ||
        before?.imputedShare?.mostlyEstimated === true;
      if (!involved) continue;
      expect(header(f.place.slug), f.place.slug).not.toMatch(/class="compare(-tap)?"/);
      expect(text(header(f.place.slug)), f.place.slug).not.toMatch(/(more|less) than fiscal/);
    }
  });

  it("Salt Lake City's first screen: no 53% cut, the estimate said up front", () => {
    const head = text(header("ut/salt-lake-city"));
    expect(head).not.toMatch(/53\.0% less/);
    expect(head).toMatch(/Census estimated most of these figures/);
  });

  it("are explained on the methods page and in the glossary", () => {
    expect(page("methods")).toContain('id="estimates"');
    expect(page("glossary")).toContain('id="census-estimate"');
  });
});

describe("records Census is known to understate (review I1)", () => {
  const header = (path: string): string => {
    const html = page(path);
    const start = html.indexOf('<div class="hero-body">');
    return html.slice(start, html.indexOf('<div class="hero-chart">', start));
  };
  const flagged = () =>
    data.places.filter((f) => {
      const latest = f.records
        .filter((r) => r.scope === "city_government" && r.spending.total.kind === "value")
        .sort((a, b) => b.fiscalYear - a.fiscalYear)[0];
      // Debt Census is known to understate mutes only the debt card (see the debt tests).
      return latest?.understates?.some((u) => u.field !== "debtOutstanding") === true;
    });

  it("exist in the data, as the data fixer's flag", () => {
    expect(flagged().map((f) => f.place.slug)).toContain("mn/minneapolis");
  });

  it("say so next to the headline, as estimated records do, and lead with no change", () => {
    for (const f of flagged()) {
      const head = text(header(f.place.slug));
      expect(head, f.place.slug).toMatch(/leave out part of what the city's own audited report/);
      // A mostly estimated record says it is Census's estimate; otherwise, Census's count.
      expect(head, f.place.slug).toMatch(
        /Census counts \$[\d.,]+\s(billion|million) of spending by|Census estimates .+ spent \$/,
      );
      expect(header(f.place.slug), f.place.slug).toContain('href="/methods/#understated"');
      expect(head, f.place.slug).not.toMatch(/the most on|mostly on/);
      expect(head, f.place.slug).not.toMatch(/(more|less) than fiscal/);
      expect(header(f.place.slug), f.place.slug).not.toMatch(/class="compare(-tap)?"/);
    }
  });

  it("Minneapolis's first screen: the audited housing figure, no 11.2% fall", () => {
    const head = text(header("mn/minneapolis"));
    expect(head).toContain("$198.4 million");
    expect(head).not.toMatch(/11\.2% less/);
  });

  it("are explained on the methods page", () => {
    expect(page("methods")).toContain('id="understated"');
  });
});

describe("federal awards wording (review I5, M5)", () => {
  it("never shows a bare $0 for a city government with no award found or a net negative", () => {
    const html = place("ak/anchorage");
    const detail = html.slice(html.indexOf('id="flows-detail"'));
    expect(text(detail)).not.toMatch(/The city government\s+\$0\b/);
    expect(text(html)).not.toContain("The exact net amount is under");
    // Loans' negative subsidy cost is a net figure and says so.
    expect(text(detail)).toMatch(/−\$2,468,102 \(net\)/);
  });

  it("calls Census's federal aid what it is: paid directly, and never as $0 (QA cities-a M1)", () => {
    const huntsville = text(place("al/huntsville"));
    expect(huntsville).toMatch(/no\s+federal aid paid directly/);
    expect(huntsville).not.toMatch(/\$0 of\s+federal aid/);
    expect(text(place("mn"))).toMatch(
      /Census counts \$[\d.]+\sbillion of\s+federal aid paid directly/,
    );
  });
});

describe("review round 2, minor items", () => {
  // The phone search icon (M1) is retired by the redesign: the search field itself is now in the
  // header's first row at every width, and submits to the places page without JavaScript.
  it("puts a working search field in every page's header (M1, redesign §3.1)", () => {
    for (const path of ["mn", "", "places"]) {
      expect(page(path)).toContain(
        '<form class="search" role="search" action="/places/" method="get">',
      );
      expect(page(path)).toContain('id="site-search" name="q"');
    }
    expect(page("places")).toContain('id="places-search"');
  });

  it("gives each compare scope its own tab title (M2)", () => {
    const titles = pages
      .filter((p) => p.path.startsWith("compare/"))
      .map((p) => /<title>([^<]*)<\/title>/.exec(p.html)?.[1] ?? "");
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("has one channel for reporting an error, on Corrections, About and every footer (I7)", () => {
    const report = 'href="https://github.com/isaacmyos/money-ledger/issues"';
    for (const path of ["corrections", "about", "mn", ""])
      expect(page(path), path).toContain(report);
    expect(page("about")).toContain('id="contact"');
  });

  it("doesn't claim nothing was ever corrected, and links the review log (M14)", () => {
    expect(text(page("corrections"))).not.toMatch(/has needed correcting so far/);
    expect(page("corrections")).toContain("/tree/main/docs/review");
  });

  it("says Montana's audit covers two years, in its row and under the total (M11)", () => {
    const html = text(page("audit-findings"));
    expect(html).toMatch(/one audit of two years/);
    expect(html).toMatch(/Montana's latest audit covers two fiscal years/);
  });

  it("marks no main section as current on the national findings page (M12)", () => {
    const nav = /<nav class="site-nav"[\s\S]*?<\/nav>/.exec(page("audit-findings"))?.[0] ?? "";
    expect(nav).not.toContain('aria-current="page"');
  });

  it("tells readers without JavaScript what to do, and shows each chart once (M13)", () => {
    expect(page("compare")).toContain("<noscript>");
    expect(page("places")).toContain("<noscript>");
    expect(place("mn")).toMatch(/<noscript><p class="dollars-label">/);
  });

  it("gives the home map its source chips and explains its groups (I11, M22)", () => {
    const html = page("");
    const map = html.slice(
      html.indexOf('id="home-map"'),
      html.indexOf("</figcaption>", html.indexOf('id="home-map"')),
    );
    expect(map.match(/class="chip"/g)?.length).toBe(2);
    // One sentence and a link; the groups are explained on the method page (polish pass).
    expect(map).toContain('href="/methods/#scope"');
    expect(text(page("methods"))).toMatch(/about a fifth of the states/);
  });

  it("links the data page to the repository and finding tags to the glossary (M7)", () => {
    expect(page("data")).toContain(
      'href="https://github.com/isaacmyos/money-ledger/tree/main/data"',
    );
    const findings = pages.find(
      (p) => p.path.endsWith("audit-findings") && p.html.includes(">Material weakness<"),
    );
    expect(findings?.html).toContain(
      '<a href="/glossary/#material-weakness">Material weakness</a>',
    );
  });

  it("writes per resident, never per person, in exact figures (M8)", () => {
    expect(text(place("mn"))).not.toMatch(/per person/);
  });
});
