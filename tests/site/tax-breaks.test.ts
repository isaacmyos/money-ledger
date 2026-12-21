// The Tax breaks page under a state's Revenue tab (site/pages/tax-breaks.ts), rendered from the
// real data: it exists where a state's report is built, quotes the report's definitions and its
// words on adding, shows the report's marks in words (never $0 for a figure it doesn't give),
// adds nothing; the Revenue tab leads to it or says why it's missing; the state's search has a
// row for the page and each tax break; and Ask AI's get_tax_breaks answers from the same file.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { taxBreaksFile } from "../../site/pages/tax-breaks-data.ts";
import { entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const BUILT = readdirSync(join(ROOT, "data", "tax-breaks")).map((f) => f.replace(".json", ""));
let data: SiteData;
let facts: Facts;
const pagesOf = new Map<string, Map<string, string>>();

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const placeOf = (id: string) => data.places.find((x) => x.place.id === id)!;

function pages(id: string): Map<string, string> {
  let m = pagesOf.get(id);
  if (m === undefined) {
    m = new Map(renderPlace(data, placeOf(id)).map((p) => [p.path, p.html]));
    pagesOf.set(id, m);
  }
  return m;
}

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  facts = memoryFacts(askData(data));
}, 180_000);

describe("the Tax breaks page", () => {
  it("exists exactly where a state's report is built, once", () => {
    for (const id of [...BUILT, "48", "53"]) {
      const slug = placeOf(id).place.slug;
      const paths = [...pages(id).keys()].filter((p) => p.endsWith("/tax-breaks"));
      expect(paths, id).toEqual(BUILT.includes(id) ? [`${slug}/revenue/tax-breaks`] : []);
    }
  });

  it("quotes the report's definitions and its words on adding, and adds nothing", () => {
    for (const id of BUILT) {
      const f = taxBreaksFile(data, id)!;
      const t = text(entryOf(pages(id), `${placeOf(id).place.slug}/revenue/tax-breaks`));
      expect(t).toContain(f.report.title);
      for (const d of f.report.definitions) expect(t).toContain(d.quote.slice(0, 60));
      expect(t).toContain(f.report.totals.quote.slice(0, 60));
      expect(t).toContain("aren't added up here");
      expect(t).not.toMatch(/\bTotal\b.*\$[\d.]+[MB]\b.*all tax breaks/i);
      // Every line of the report is a row of the page.
      const html = entryOf(pages(id), `${placeOf(id).place.slug}/revenue/tax-breaks`);
      const rows = f.tables.reduce((s, x) => s + x.rows.length, 0);
      expect(html.match(/<tr id="tb-/g)?.length, id).toBe(rows);
    }
  });

  it("shows the report's marks in words, never as $0", () => {
    const mn = text(entryOf(pages("27"), "mn/revenue/tax-breaks"));
    expect(mn).toContain("under $50,000");
    expect(mn).toContain("in another line");
    const ny = text(entryOf(pages("36"), "ny/revenue/tax-breaks"));
    expect(ny).toContain("no estimate");
    expect(ny).toContain("not in effect");
    // The one printed total that differs from its lines is said.
    expect(ny).toContain("$1.4 million less than its lines");
  });

  it("states North Carolina's sum only with its caveat", () => {
    const nc = text(entryOf(pages("37"), "nc/revenue/tax-breaks"));
    expect(nc).toContain("The report states one total");
    expect(nc).toContain("$10.5 billion");
    expect(nc).toContain("provided for comparative purposes only");
  });
});

describe("the Revenue tab", () => {
  it("leads to the page, or says why the state's report isn't here, or that it isn't added yet", () => {
    expect(pages("27").get("mn/revenue")).toContain('href="/mn/revenue/tax-breaks/"');
    expect(text(entryOf(pages("53"), "wa/revenue"))).toContain(
      "Tax breaks aren't on this site: Washington's Department of Revenue",
    );
    expect(text(entryOf(pages("41"), "or/revenue"))).toContain(
      "hasn't been added to this site yet",
    );
    expect(pages("48").get("tx/revenue")).toContain('href="/tx/revenue/tax-breaks/"');
    // Only the state government's own revenue page carries it.
    expect(pages("27").get("mn/state-and-local/revenue")).not.toContain("tax-breaks");
  });
});

describe("search and Ask", () => {
  it("lead to the page and to each tax break's row", () => {
    const rows = placeSearchIndex(data, placeOf("37"))!.rows.map((r) => [r[1], r[3]]);
    expect(rows).toContainEqual(["Tax breaks", "revenue/tax-breaks/"]);
    expect(
      rows.some(
        ([n, h]) =>
          n === "Food for Home Consumption" && (h ?? "").includes("#tb-sales-and-use-tax-"),
      ),
    ).toBe(true);
  });

  it("get_tax_breaks answers from the same file, never adds, and says why where there is none", () => {
    const out = runTool(facts, "get_tax_breaks", { place: "New York", search: "film" });
    expect(isError(out)).toBe(false);
    const o = out as Record<string, unknown> & { summary: string[] };
    expect(o.summary.join(" ")).toMatch(/cannot be summed/);
    expect(o.summary.join(" ")).toMatch(/Never add or compare/);
    expect(JSON.stringify(o.matches)).toContain("Empire State film production credit");
    const mn = runTool(facts, "get_tax_breaks", { place: "Minnesota", tax: "sales" }) as Record<
      string,
      unknown
    >;
    expect(JSON.stringify(mn.by_tax)).toContain("General Sales & Use Tax");
    const wa = runTool(facts, "get_tax_breaks", { place: "Washington" }) as Record<string, unknown>;
    expect(String(wa.why)).toContain("automated requests");
    expect(isError(runTool(facts, "get_tax_breaks", { place: "Chicago" }))).toBe(true);
  });
});
