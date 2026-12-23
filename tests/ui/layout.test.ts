import { describe, expect, it } from "vitest";
import type { StampedSource } from "../../schema/types.ts";
import { categoryList } from "../../site/ui/components/category-list.ts";
import { comparisonBar } from "../../site/ui/components/comparison-bar.ts";
import {
  columns,
  linkList,
  pageIntro,
  scopeSwitch,
  searchField,
  section,
} from "../../site/ui/components/layout.ts";
import { receiptBody } from "../../site/ui/components/receipt.ts";
import { figure } from "../../site/ui/figure.ts";
import { show } from "../../site/ui/format.ts";
import { cssPart, uiCss } from "../../site/ui/assets.ts";

const SOURCE: StampedSource = {
  id: "s",
  name: "Test <Bureau>",
  dataset: "Table 1",
  url: "https://example.gov/t.csv",
  coversYear: 2024,
  retrieved: "2026-12-11",
  sha256: null,
  terms: "Public domain",
  page: null,
  pageWhy: "No page",
  sourceUpdated: { date: null, basis: "not-stated", detail: "Looked" },
};

describe("layout components", () => {
  it("title a section and tie it to its heading", () => {
    const html = section({
      id: "debt",
      title: "Debt & bonds",
      intro: "One line.",
      body: "<p>x</p>",
    });
    expect(html).toContain('aria-labelledby="debt-title"');
    expect(html).toContain('<h2 class="section-title" id="debt-title">Debt &amp; bonds</h2>');
    expect(columns("a", "b")).toContain('<div class="column">b</div>');
  });

  it("mark the current scope as the current page, with real links", () => {
    const html = scopeSwitch({
      label: "Which governments",
      options: [
        { label: "State government", href: "/mn/", current: true },
        { label: "State and local", href: "/mn/state-and-local/", current: false },
      ],
      note: "Explained.",
    });
    expect(html).toContain('href="/mn/" aria-current="page"');
    expect(html).toContain('href="/mn/state-and-local/">');
    expect(html.match(/aria-current/g)).toHaveLength(1);
  });

  it("escape link list labels and let a search field filter the list", () => {
    const list = linkList({ items: [{ label: "<b>", href: "/x/", meta: "$1" }], id: "places" });
    expect(list).toContain("&lt;b&gt;");
    expect(list).toContain('id="places"');
    // Short labels (state names) take two columns even on a phone, and are dense on wide screens.
    const short = linkList({ items: [{ label: "Iowa", href: "/ia/" }], short: true });
    expect(short).toContain('class="links links--dense links--short"');
    // Only the home page has one, so its rules live in extra.css with the map.
    expect(cssPart("extra")).toMatch(/\.links--short \{\s*columns: 2;/);
    const field = searchField({
      id: "q",
      label: "Search",
      placeholder: "Type",
      action: "/places/",
      filters: "places",
      suggestions: ["Minnesota"],
    });
    expect(field).toContain('data-filter="places"');
    expect(field).toContain('list="q-suggestions"');
    expect(field).toContain('<option value="Minnesota">');
    expect(field).toContain('action="/places/" method="get"');
  });

  it("give a page without a money answer one h1", () => {
    expect(pageIntro({ title: "How we count" }).match(/<h1/g)).toHaveLength(1);
  });

  it("ship the page layout styles with the rest", () => {
    // The scope switch is a link .seg now (redesign §3.1); its note keeps the page layout rule.
    expect(uiCss()).toContain(".switch-note");
    expect(uiCss()).toContain(".switch .seg");
  });
});

describe("receipts on figures", () => {
  const receipt = receiptBody(SOURCE, { sourceId: "s", items: ["E62"], note: "A note." });

  it("show the source under the exact value, escaped", () => {
    const html = figure({
      display: show({ kind: "value", amount: 12_800_000_000 }),
      label: "Police",
      receipt,
    });
    expect(html).toContain('class="pop-source"');
    expect(html).toContain("Test &lt;Bureau&gt;");
    expect(html).toContain("E62");
    expect(html).toContain("$12,800,000,000");
  });

  it("make an already-exact figure tappable when it has a source", () => {
    const html = figure({ display: show({ kind: "value", amount: 500 }), label: "x", receipt });
    expect(html).toContain("popovertarget");
  });

  it("travel through category lists, including the drawer", () => {
    const parts = Array.from({ length: 9 }, (_, i) => ({
      label: `C${i}`,
      amount: { kind: "value" as const, amount: (9 - i) * 1e6 },
      receipt,
    }));
    const html = categoryList({ title: "T", parts, drawerId: "d" });
    expect(html.match(/class="pop-source"/g)?.length).toBe(9);
  });

  it("link comparison rows to their place", () => {
    const html = comparisonBar({
      title: "T",
      rows: [{ label: "Iowa", amount: { kind: "value", amount: 5 }, href: "/ia/" }],
    });
    expect(html).toContain('<a href="/ia/">Iowa</a>');
  });
});

describe("dollars toggle", () => {
  it("shows the adjusted view first and keeps both views in the page", async () => {
    const { dollarsToggle } = await import("../../site/ui/components/dollars-toggle.ts");
    const html = dollarsToggle({ adjusted: "<p>A</p>", actual: "<p>B</p>" });
    expect(html).toContain('data-view="adjusted"');
    expect(html).toContain('data-show="adjusted" aria-pressed="true"');
    expect(html).toContain("<p>A</p>");
    expect(html).toContain("<p>B</p>");
  });
});
