import { describe, expect, it } from "vitest";
import type { Amount, StampedSource } from "../../schema/types.ts";
import { dollarsOfHundred, PROGRAMS, splitTop, type Part } from "../../site/ui/categories.ts";
import { splitNotes } from "../../site/ui/components/split-notes.ts";
import { show, showPerPerson } from "../../site/ui/format.ts";
import { figure } from "../../site/ui/figure.ts";
import { linearScale } from "../../site/ui/scale.ts";
import { transformSync } from "esbuild";
import { UI_CSS_BUDGET, uiCss, uiJs } from "../../site/ui/assets.ts";
import { renderStyleguide } from "../../site/ui/styleguide.ts";
import { categoryList } from "../../site/ui/components/category-list.ts";
import { comparisonBar } from "../../site/ui/components/comparison-bar.ts";
import { drawer, drawerLink } from "../../site/ui/components/drawer.ts";
import { NAV, page } from "../../site/ui/components/frame.ts";
import { glossaryTerm } from "../../site/ui/components/glossary.ts";
import { goDeeper } from "../../site/ui/components/go-deeper.ts";
import {
  emptyState,
  errorState,
  missingData,
  notApplicable,
} from "../../site/ui/components/notices.ts";
import { perHundredBar } from "../../site/ui/components/per-hundred.ts";
import { receiptChip } from "../../site/ui/components/receipt.ts";
import { dataStamp } from "../../site/ui/components/stamp.ts";
import { statCard } from "../../site/ui/components/stat-card.ts";
import { trendChart } from "../../site/ui/components/trend-chart.ts";

const v = (amount: number): Amount => ({ kind: "value", amount });
const NR: Amount = { kind: "not_reported" };
const NA: Amount = { kind: "not_applicable" };
const OB: Amount = { kind: "outside_basis" };

/** Any rendered dollar zero: "$0", "$0.00", "$0B"... but not "$0.42". */
const DOLLAR_ZERO = /\$0(?![.,]?\d)/;

const SOURCE: StampedSource = {
  id: "test-source",
  name: "Test <Bureau> & Co",
  dataset: "Table 1",
  url: "https://example.gov/data.csv",
  coversYear: 2024,
  retrieved: "2026-12-11",
  sha256: "a".repeat(64),
  terms: "Public domain",
  page: "https://example.gov/table-1",
  sourceUpdated: { date: "2026-12-20", basis: "portal-metadata", checked: "2026-12-23" },
};

/** Visible text with the apostrophes and ampersands a reader sees. */
const words = (html: string): string => text(html).replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Visible text only, without tags or icon geometry. */
function text(html: string): string {
  return html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "");
}

function parts(n: number): Part[] {
  return Array.from({ length: n }, (_, i) => ({
    label: `Category ${i + 1}`,
    amount: v((n - i) * 1_000_000),
  }));
}

describe("missing data never renders as zero", () => {
  it("missing-data box", () => {
    const html = missingData({
      body: "Example City did not report police spending for fiscal 2024.",
      learnMore: { href: "/methods/#missing", label: "How we handle missing data" },
    });
    expect(html).toContain("Not reported by this government");
    expect(html).toContain('href="/methods/#missing"');
    expect(html).not.toMatch(DOLLAR_ZERO);
    // The body text names the year; the box itself adds no figures.
    expect(text(html).replace("fiscal 2024", "")).not.toMatch(/\d/);
  });
  it("figures", () => {
    for (const size of ["hero-num", "large", "medium", "small"] as const) {
      const missing = figure({ display: show(NR), label: "Police", size });
      const na = figure({ display: show(NA), label: "Schools", size });
      expect(missing).toContain("Not reported");
      expect(na).toContain("Doesn't apply");
      expect(missing + na).not.toMatch(DOLLAR_ZERO);
    }
  });
  it("outside-basis figures say so and explain why", () => {
    for (const size of ["hero-num", "large", "medium", "small"] as const) {
      const html = figure({
        display: show(OB),
        label: "Utilities",
        size,
        basisNote: "Custom note.",
      });
      expect(html).toContain("Not counted in this measure");
      expect(html).toContain("Custom note.");
      expect(html).toMatch(/popovertarget="(basis-[a-z0-9]+)"[\s\S]*id="\1" popover/);
      expect(html).not.toMatch(DOLLAR_ZERO);
    }
    expect(figure({ display: show(OB), label: "Utilities" })).toContain(
      "leaves it out by definition",
    );
  });
  it("per-person figures from missing totals", () => {
    const html = figure({ display: showPerPerson(NR, 5_000_000), label: "Per resident" });
    expect(html).toContain("Not reported");
    expect(html).not.toMatch(DOLLAR_ZERO);
  });
  it("stat cards", () => {
    const html = statCard({
      title: "Police",
      figures: [
        {
          label: "Total",
          display: show(NR),
          comparison: { text: "should not show", direction: "up" },
        },
        { label: "Per resident", display: showPerPerson(NR, 100) },
        { label: "Utilities", display: show(OB) },
      ],
    });
    expect(html).not.toMatch(DOLLAR_ZERO);
    expect(html).not.toContain("should not show");
  });
  it("comparison bars draw no bar for a missing value", () => {
    const html = comparisonBar({
      title: "Per resident",
      rows: [
        { label: "A", amount: v(100), subject: true },
        { label: "B", amount: NR },
        { label: "C", amount: OB },
      ],
    });
    expect(html.match(/class="cmp-svg"/g)).toHaveLength(1);
    expect(html).toContain("Not counted in this measure");
    expect(html).toContain("Not reported");
    expect(html).not.toMatch(DOLLAR_ZERO);
  });
  it("category lists and the $100 bar leave unreported categories out, by name", () => {
    const input = [
      ...parts(3),
      { label: "Transit", amount: NR },
      { label: "Hospitals", amount: NA },
      { label: "Utilities", amount: OB },
    ];
    for (const html of [
      categoryList({ title: "T", parts: input, drawerId: "d" }),
      perHundredBar({ title: "T", parts: input }),
    ]) {
      expect(html).toContain("Not reported, so not included: Transit.");
      expect(html).toContain("Not counted in this measure: Utilities.");
      expect(html).not.toContain("Hospitals");
      expect(html).not.toMatch(DOLLAR_ZERO);
    }
  });
  it("trend charts break the line at missing years", () => {
    const points = [2018, 2019, 2020, 2021, 2022, 2023, 2024].map((year) => ({
      year,
      amount: year === 2020 ? NR : year === 2022 ? OB : v(year * 1000),
    }));
    const html = trendChart({ id: "t", title: "Spending", points, valueLabel: "Spending" });
    expect(html.match(/<path class="line"/g)).toHaveLength(2);
    expect(html).toContain('<circle class="dot"'); // 2021 stands alone between the gaps
    expect(html).toContain("Not counted in this measure for 2022");
    expect(html).toContain('<td><span class="muted">Not counted in this measure</span></td>');
    expect(html).toContain(
      '<tr><th scope="row">2020</th><td><span class="muted">Not reported</span></td></tr>',
    );
    expect(html).toContain("No figure reported for 2020");
  });
  it("trend charts treat a year missing from the series as a gap, not a straight line", () => {
    const points = [2012, 2013, 2016, 2017].map((year) => ({ year, amount: v(year * 10) }));
    const html = trendChart({ id: "t", title: "Spending", points, valueLabel: "Spending" });
    expect(html.match(/<path class="line"/g)).toHaveLength(2);
    expect(html).toContain("No figure reported for 2014 and 2015");
    expect(html).toContain(
      '<tr><th scope="row">2014</th><td><span class="muted">Not reported</span></td></tr>',
    );
  });
});

describe("trend chart value labels", () => {
  const html = trendChart({
    id: "t",
    title: "Spending",
    points: [2020, 2021, 2022].map((year) => ({ year, amount: v(40_000_000_000 + year) })),
    valueLabel: "Spending",
  });
  // The gutter moved to the right, labels left-aligned, as on MN (redesign §3.1).
  it("sit in their own gutter, outside the plot the line is drawn in", () => {
    const ticks = /<svg class="chart-ticks"[^>]*>([\s\S]*?)<\/svg>/.exec(html)?.[1] ?? "";
    const plot = /<svg class="chart-svg"[\s\S]*$/.exec(html)?.[0] ?? "";
    expect(ticks).toContain("$40B");
    expect(ticks).toContain('text-anchor="start"');
    expect(plot).not.toMatch(/<text class="tick"[^>]*>\$/);
    expect(html).toMatch(/class="chart chart--gutter-[sml]"/);
  });
  it("size the gutter to the longest label", async () => {
    const { gutterClass } = await import("../../site/ui/components/trend-chart.ts");
    expect(gutterClass(["$0", "$80B"])).toBe("chart--gutter-s");
    expect(gutterClass(["$0", "$15,000"])).toBe("chart--gutter-m");
    expect(gutterClass(["-$150,000"])).toBe("chart--gutter-l");
  });
});

describe("go deeper card", () => {
  it("is one link with the site's name and a line on what is there, escaped", () => {
    const html = goDeeper({
      name: "A <b> site",
      href: "https://x.example/?a=1&b=2",
      line: "More & more.",
    });
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="https://x.example/?a=1&amp;b=2"');
    expect(html).toContain("A &lt;b&gt; site");
    expect(html).toContain("More &amp; more.");
    expect(html).toContain('aria-label="Go deeper"');
  });
});

describe("trend chart end label", () => {
  const endY = (html: string) =>
    Number(/<circle class="dot dot--end"[^>]*cy="([\d.]+)"/.exec(html)?.[1]);
  const labelY = (html: string) =>
    Number(/<text class="end-label"[^>]*y="([\d.]+)"/.exec(html)?.[1]);
  const chart = (values: number[]) =>
    trendChart({
      id: "t",
      title: "T",
      valueLabel: "T",
      points: values.map((n, i) => ({ year: 2020 + i, amount: v(n) })),
    });
  it("sits above a line that rises into the last point", () => {
    const html = chart([100, 200, 300]);
    expect(labelY(html)).toBeLessThan(endY(html));
  });
  it("moves below a line that comes down into the last point, so the line never crosses it", () => {
    const html = chart([380, 400, 250]);
    expect(labelY(html)).toBeGreaterThan(endY(html));
  });
  it("also moves below a drop just before a flat last year (the label's whole width counts)", () => {
    const html = chart([300, 320, 310, 330, 320, 300, 310, 320, 400, 250, 252]);
    expect(labelY(html)).toBeGreaterThan(endY(html));
  });
});

describe("tap targets", () => {
  const css = uiCss();
  it("grow a short tappable figure's hit area to the tap size (min, not max)", () => {
    expect(css).not.toMatch(/max\(0px, calc\(\(var\(--tap\) - 100%\) \/ -2\)\)/);
    expect(css.match(/min\(0px, calc\(\(var\(--tap\) - 100%\) \/ -2\)\)/g)).toHaveLength(2);
  });
});

describe("splitTop", () => {
  it("keeps the top six and folds the rest", () => {
    const split = splitTop(parts(10));
    expect(split.top.map((s) => s.label)).toEqual(parts(6).map((p) => p.label));
    expect(split.rest).toHaveLength(4);
    expect(split.restAmount).toBe(4_000_000 + 3_000_000 + 2_000_000 + 1_000_000);
  });
  it("names a lone leftover instead of calling it everything else", () => {
    const split = splitTop(parts(7));
    expect(split.top).toHaveLength(7);
    expect(split.rest).toHaveLength(0);
    expect(split.restAmount).toBeNull();
  });
  it("always folds a catch-all, and lists it last", () => {
    const split = splitTop([
      ...parts(7),
      { label: "Other", amount: v(50_000_000), catchAll: true },
    ]);
    expect(split.top.map((s) => s.label)).not.toContain("Other");
    expect(split.rest.at(-1)?.label).toBe("Other");
  });
  it("lists outside-basis categories apart from unreported ones", () => {
    const split = splitTop([
      { label: "A", amount: v(1) },
      { label: "B", amount: NR },
      { label: "C", amount: { kind: "outside_basis" } },
    ]);
    expect(split.notReported).toEqual(["B"]);
    expect(split.outsideBasis).toEqual(["C"]);
    expect(split.top.map((s) => s.label)).toEqual(["A"]);
  });
  it("computes shares of the reported total only", () => {
    const split = splitTop([
      { label: "A", amount: v(75) },
      { label: "B", amount: v(25) },
      { label: "C", amount: NR },
    ]);
    expect(split.top.map((s) => s.share)).toEqual([0.75, 0.25]);
    expect(split.notReported).toEqual(["C"]);
  });
  it("refuses negative amounts", () => {
    expect(() => splitTop([{ label: "A", amount: v(-1) }])).toThrow(RangeError);
  });
  it("ranks a source's own catch-all by size, like any category (QA states-a, Alaska)", () => {
    const split = splitTop([
      { label: "Federal aid", amount: v(49) },
      { label: "Other revenue", amount: v(24) },
      { label: "Other taxes", amount: v(14) },
      { label: "Charges", amount: v(8) },
      { label: "Corporate", amount: v(4) },
    ]);
    expect(split.top.map((s) => s.label).slice(0, 2)).toEqual(["Federal aid", "Other revenue"]);
  });
  it("gives no row of the six to a share under $1 (QA states-a 5, states-c 13)", () => {
    const split = splitTop([
      ...parts(6),
      { label: "Tiny", amount: v(1_000) },
      ...parts(8).slice(6),
    ]);
    expect(split.top.map((s) => s.label)).not.toContain("Tiny");
    expect(split.top.every((s) => s.whole >= 1)).toBe(true);
    expect(split.rest.map((s) => s.label)).toContain("Tiny");
  });
  it("rounds once, by largest remainder, so the six rows and the rest sum to 100", () => {
    for (const n of [3, 7, 9, 12]) {
      const split = splitTop(parts(n));
      const wholes = [...split.top.map((s) => s.whole), split.restWhole ?? 0];
      expect(wholes.reduce((a, b) => a + b, 0)).toBe(100);
      // Largest remainder: each whole is its exact share rounded down or up, never further.
      for (const s of split.top) expect(Math.abs(s.whole - s.share * 100)).toBeLessThan(1);
    }
  });
  it("names real zeros once instead of listing $0 rows (review M4)", () => {
    const split = splitTop([...parts(8), { label: "Income taxes", amount: v(0) }]);
    expect([...split.top, ...split.rest].map((s) => s.label)).not.toContain("Income taxes");
    expect(split.none).toEqual(["Income taxes"]);
    expect(splitNotes(split, { zeros: true })).toContain("None recorded: Income taxes.");
    // With the list's year, the line names it: a tax never levied isn't a one-year gap.
    expect(splitNotes(split, { zeros: true, period: "fiscal 2024" })).toContain(
      "None recorded in fiscal 2024: Income taxes.",
    );
    expect(splitNotes(split)).not.toContain("None recorded");
  });
});

describe("dollarsOfHundred", () => {
  it("always sums to exactly 100", () => {
    const cases = [
      [1, 1, 1],
      [0.3333, 0.3333, 0.3334],
      [50, 30, 15, 4, 0.6, 0.3, 0.1],
      [7, 7, 7, 7, 7, 7, 7],
    ];
    for (const c of cases) expect(dollarsOfHundred(c).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("gives ties to the earlier, larger item", () => {
    expect(dollarsOfHundred([1, 1, 1])).toEqual([34, 33, 33]);
  });
  it("returns zeros for an empty total", () => {
    expect(dollarsOfHundred([0, 0])).toEqual([0, 0]);
  });
});

describe("linearScale", () => {
  it("starts at zero and ends on a round number", () => {
    expect(linearScale([36e9, 56e9])).toEqual({ min: 0, max: 60e9, ticks: [0, 20e9, 40e9, 60e9] });
  });
  it("covers negative values", () => {
    const scale = linearScale([-5, 12]);
    expect(scale.min).toBeLessThanOrEqual(-5);
    expect(scale.ticks).toContain(0);
  });
  it("handles all-zero data and refuses NaN", () => {
    expect(linearScale([0, 0])).toEqual({ min: 0, max: 1, ticks: [0, 1] });
    expect(() => linearScale([Number.NaN])).toThrow(RangeError);
  });
  it("keeps float error out of ticks", () => {
    for (const t of linearScale([0.3]).ticks) expect(String(t).length).toBeLessThan(6);
  });
});

describe("components", () => {
  it("escape every piece of data text", () => {
    const evil = '<img src=x onerror="alert(1)">';
    const html = [
      categoryList({ title: evil, parts: [{ label: evil, amount: v(1) }], drawerId: "d" }),
      comparisonBar({ title: evil, rows: [{ label: evil, amount: v(1) }] }),
      receiptChip({
        source: { ...SOURCE, name: evil },
        ref: { sourceId: "x", items: [evil] },
        field: evil,
      }),
      glossaryTerm({ term: evil, definition: evil }),
    ].join("");
    expect(html).not.toContain("<img");
  });
  it("cap stat cards at three figures", () => {
    const f = { label: "x", display: show(v(1)) };
    expect(() => statCard({ title: "t", figures: [f, f, f, f] })).toThrow(RangeError);
    expect(() => statCard({ title: "t", figures: [] })).toThrow(RangeError);
    expect(statCard({ title: "t", figures: [], note: "<p>n</p>" })).toContain("<p>n</p>");
  });
  it("round on the surface and give the exact figure on tap", () => {
    const html = figure({ display: show(v(12_834_221_004)), label: "Spending" });
    expect(html).toContain("$12.8B");
    expect(html).toContain("$12,834,221,004");
    expect(html).toMatch(/popovertarget="(fig-[a-z0-9]+)"[\s\S]*id="\1" popover/);
  });
  it("skip the tap when the surface is already exact", () => {
    expect(figure({ display: show(v(1234)), label: "x" })).not.toContain("popover");
  });
  it("show six categories plus everything else, summing to $100", () => {
    const html = perHundredBar({ title: "Of every $100", parts: parts(10) });
    const dollars = [...html.matchAll(/<span class="legend-value">\$(\d+)<\/span>/g)].map((m) =>
      Number(m[1]),
    );
    expect(dollars).toHaveLength(7);
    expect(dollars.reduce((a, b) => a + b, 0)).toBe(100);
    expect(html).toContain("Everything else");
    expect(html).toContain("4 smaller categories");
  });
  it("count programs as programs, with all others in one row (QA states-a 8)", () => {
    const html = categoryList({
      title: "Grants by program",
      parts: [
        ...parts(9),
        {
          label: "All other programs",
          amount: { kind: "value", amount: 99_000_000 },
          catchAll: true,
        },
      ],
      drawerId: "programs",
      noun: PROGRAMS,
    });
    expect(html).toContain("3 more programs and all others");
    expect(html).not.toContain("categories");
  });
  it("show the same whole share in the bar and the list (QA states-b 4, states-c 12)", () => {
    const list = [
      { label: "A", amount: v(22.53) },
      { label: "B", amount: v(9.57) },
      { label: "C", amount: v(14.49) },
      { label: "D", amount: v(8.5) },
      { label: "E", amount: v(20.1) },
      { label: "F", amount: v(12.3) },
      { label: "G", amount: v(7.2) },
      { label: "H", amount: v(5.31) },
    ];
    const bar = perHundredBar({ title: "Of every $100", parts: list });
    const cats = categoryList({ title: "Where", parts: list, drawerId: "x" });
    const dollars = [...bar.matchAll(/<span class="legend-value">\$(\d+)<\/span>/g)].map(
      (m) => m[1],
    );
    const shares = [...cats.matchAll(/<span class="cat-share">(\d+)%<\/span>/g)].map((m) => m[1]);
    expect(shares).toEqual(dollars);
  });
  it("open everything else in a drawer with exact figures", () => {
    const html = categoryList({ title: "Where", parts: parts(9), drawerId: "rest" });
    expect(html).toContain('href="#rest" data-drawer="rest"');
    expect(html).toContain('<dialog class="drawer" id="rest" aria-labelledby="rest-title"');
    expect(html).toContain("$1,000,000");
  });
  it("give the receipt its source, lines and fingerprint", () => {
    const html = receiptChip({
      source: SOURCE,
      ref: { sourceId: SOURCE.id, items: ["E01", "E02"] },
      field: "Police",
    });
    expect(html).toContain('href="https://example.gov/data.csv"');
    expect(html).toContain("E01, E02");
    expect(html).toContain("aaaaaaaaaaaa");
    expect(html).toContain("Test &lt;Bureau&gt; &amp; Co");
  });
  it("give the receipt the publisher's date in words, our retrieval, the page and the file", () => {
    const t = words(
      receiptChip({ source: SOURCE, ref: { sourceId: SOURCE.id, items: [] }, field: "Police" }),
    );
    expect(t).toContain("Updated by publisher");
    expect(t).toContain("December 20, 2026 (data portal's record, after we retrieved it)");
    expect(t).toContain("December\u00A011, 2026");
    expect(t).toContain("View source page");
    expect(t).toContain("File");
    expect(t).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    const same = receiptChip({
      source: {
        ...SOURCE,
        page: SOURCE.url,
        sourceUpdated: { date: "2025-01", basis: "document-date", detail: "x" },
      },
      ref: { sourceId: SOURCE.id, items: [] },
      field: "Police",
    });
    expect(words(same)).toContain("January 2025 (date printed in the document)");
    expect(same.match(/href="https:\/\/example\.gov\/data\.csv"/g)).toHaveLength(1);
    const none = receiptChip({
      source: {
        ...SOURCE,
        page: null,
        pageWhy: "No page",
        sourceUpdated: { date: null, basis: "not-stated", detail: "Looked" },
      },
      ref: { sourceId: SOURCE.id, items: [] },
      field: "Police",
    });
    expect(text(none)).toContain("Not stated by the publisher");
    expect(text(none)).not.toContain("View source page");
  });
  it("render the remaining states", () => {
    expect(notApplicable({ title: "This city doesn't run its own schools", body: "b" })).toContain(
      "notice--na",
    );
    expect(emptyState({ title: "No places match", body: "b" })).toContain("notice--empty");
    expect(errorState({ title: "e", body: "b", live: true })).toContain('role="alert"');
    expect(dataStamp({ through: "fiscal 2024", updated: "2026-12-11" })).toContain(
      "December\u00A011, 2026",
    );
    expect(drawer({ id: "d", title: "t", body: "" })).toContain('<form method="dialog">');
    expect(drawerLink({ target: "d", content: "x" })).toContain('aria-haspopup="dialog"');
  });
});

describe("page frame", () => {
  const html = page({
    title: "Minnesota",
    description: "d",
    body: "<p>hi</p>",
    current: "federal",
  });
  it("has the five sections, search and a skip link", () => {
    expect(NAV.map((n) => n.label)).toEqual([
      "Places",
      "Compare",
      "Federal",
      "Transparency",
      "About",
    ]);
    for (const n of NAV) expect(html).toContain(`>${n.label}</a>`);
    expect(html).toContain('href="/federal/" aria-current="page"');
    expect(html).toContain('role="search"');
    expect(html).toContain('href="#main"');
  });

  // The redesign's header (docs/redesign-2026-12.md §3.1): the footer's theme radios are retired
  // for three buttons in the header, and search is a combobox over /data/search.json.
  it("has the theme buttons, share and the search combobox in the header", () => {
    const header = html.slice(html.indexOf("<header"), html.indexOf("</header>"));
    for (const t of ["light", "auto", "dark"])
      expect(header).toContain(`data-theme-set="${t}" aria-pressed="${t === "auto"}"`);
    expect(header).toContain('class="theme js-only" role="group" aria-label="Color theme"');
    expect(header).toContain('class="ibtn share js-only"');
    expect(header).toContain('role="combobox"');
    expect(header).toContain('aria-controls="site-results"');
    expect(header).toContain('action="/places/" method="get"');
    expect(html).not.toContain('name="theme"');
    expect(html).toContain('<div class="toast" role="status" aria-live="polite"></div>');
  });

  // One header on every page (the owner's request, December 2026): the sections move into the
  // same menu on narrow screens whether or not the page has a place's tab bar.
  it("draws the same header, with the sections' menu, with or without tabs", () => {
    const withTabs = page({
      title: "T",
      description: "d",
      body: "",
      tabs: '<nav class="tabs"></nav>',
    });
    const without = page({ title: "T", description: "d", body: "" });
    const header = (h: string): string => h.slice(h.indexOf("<header"), h.indexOf("</header>"));
    expect(header(withTabs)).toBe(header(without));
    expect(without).toContain('<header class="top">');
    expect(without).toContain('<details class="menu">');
    expect(without).toContain('<nav class="site-nav" aria-label="Main">');
  });
});

describe("Content-Security-Policy and budgets", () => {
  const html = renderStyleguide();
  it("render no inline styles or inline scripts anywhere", () => {
    expect(html).not.toMatch(/\sstyle="/);
    for (const m of html.matchAll(/<script\b([^>]*)>/g)) expect(m[1]).toMatch(/\bsrc=/);
  });
  it("label the style guide's sample values as illustrative", () => {
    expect(html).toContain("Every number on this page is illustrative");
  });
  // 14 KB since the ranked list's sort, the map's top layer and its tooltip (December 2026
  // audit); 17 KB since search groups a place's agencies, payees, jobs and local governments
  // (search-rank.ts); 19 KB since the footer's feedback form (site/feedback/form-client.ts, about
  // 1.7 KB). The page budget is 50 KB.
  it("keep the script under 19 KB and ship the tokens with the styles", () => {
    expect(Buffer.byteLength(uiJs())).toBeLessThan(19 * 1024);
    expect(uiCss()).toContain("--accent:");
    expect(uiCss()).toContain(".card {");
  });
  it("keep ui.css, minified, within its budget (polish pass: 79 KB down to under 60)", () => {
    const min = transformSync(uiCss(), { loader: "css", minify: true, target: "chrome120" }).code;
    expect(Buffer.byteLength(min)).toBeLessThanOrEqual(UI_CSS_BUDGET);
  });
});
