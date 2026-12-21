// The Contracts page under the Payees tab (site/pages/contracts.ts), rendered from the real data:
// it exists where a place's contract data is built, states each dataset's years, as-of date and
// what its amounts are, says contract values are not payments, names organizations only, links
// vendors to payee pages only on the same name; the Payees tab leads to it or says why it's
// missing; agency pages show an agency's contracts where the crosswalk's keys match exactly; the
// place's search index has a row; and Ask AI's get_contracts answers from the same file.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { classifyName } from "../../pipeline/checkbooks/lib/person.ts";
import { nameKey } from "../../shared/names.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { placeAgencies } from "../../site/pages/agency-join.ts";
import { contractsFile } from "../../site/pages/contracts-data.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { payeeLedger, payeePlan } from "../../site/pages/payees.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { capture, entryOf, firstOf, itemAt } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const BUILT = readdirSync(join(ROOT, "data", "contracts")).map((f) => f.replace(".json", ""));
let data: SiteData;
let facts: Facts;
const pagesOf = new Map<string, Map<string, string>>();

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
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

describe("the Contracts page", () => {
  it("exists exactly where a place's contract data is built", () => {
    for (const id of [...BUILT, "48", "3651000"]) {
      const f = placeOf(id);
      expect(pages(id).has(`${f.place.slug}/agencies/contracts`), id).toBe(BUILT.includes(id));
    }
  });

  it("states each dataset's years, as-of date and what its amounts are, and that they aren't payments", () => {
    for (const id of BUILT) {
      const f = placeOf(id);
      const t = text(entryOf(pages(id), `${f.place.slug}/agencies/contracts`));
      expect(t, id).toContain("not money paid");
      expect(t, id).toContain("never added to the checkbook's payments");
      expect(t, id).toMatch(/the data as of [A-Z][a-z]+ \d{1,2}, \d{4}/);
      expect(t, id).toContain("What the amounts are:");
      for (const d of contractsFile(data, id)!.datasets) expect(t).toContain(d.yearDefinition);
    }
    const chicago = text(entryOf(pages("1714000"), "il/chicago/agencies/contracts"));
    expect(chicago).toContain("Calendar year 2025");
    expect(chicago).toContain("By procurement type");
    const detroit = text(entryOf(pages("2622000"), "mi/detroit/agencies/contracts"));
    expect(detroit).toMatch(/Active on [A-Z][a-z]+ \d{1,2}, 2026/);
    expect(detroit).toContain("Not shown: the dataset has no department or agency field.");
  });

  it("names organizations only, and links a vendor to a payee page only on the same name", () => {
    for (const id of BUILT) {
      const f = placeOf(id);
      const html = entryOf(pages(id), `${f.place.slug}/agencies/contracts`);
      const ledger = payeeLedger(data, id);
      const pageNames = new Map<string, string>();
      if (ledger !== null)
        for (const [i, s] of payeePlan(ledger).payees)
          pageNames.set(`/${f.place.slug}/agencies/payee/${s}/`, itemAt(ledger.payees, i)[0]);
      for (const m of html.matchAll(/<a href="([^"]+\/payee\/[^"]+)">([^<]+)<\/a>/g)) {
        const name = capture(m, 2).replace(/&amp;/g, "&").replace(/&#39;/g, "'");
        expect(pageNames.has(capture(m, 1)), m[1]).toBe(true);
        expect(nameKey(entryOf(pageNames, capture(m, 1)))).toBe(nameKey(name));
      }
      for (const d of contractsFile(data, id)!.datasets)
        for (const p of d.periods)
          for (const v of p.vendors.rows) expect(classifyName(v.name).kind).toBe("organization");
    }
  });
});

describe("the Payees tab", () => {
  it("leads to the page, or says why the place's contracts aren't here", () => {
    expect(pages("1714000").get("il/chicago/agencies")).toContain(
      'href="/il/chicago/agencies/contracts/"',
    );
    const tx = text(entryOf(pages("48"), "tx/agencies"));
    expect(tx).toContain("Contracts aren't on this site: Texas publishes its contracts only");
    const wi = text(entryOf(pages("55"), "wi/agencies"));
    expect(wi).toContain("rules for automated tools");
  });
});

describe("agency pages", () => {
  it("show an agency's contracts where the crosswalk's keys match exactly", () => {
    const chicago = placeOf("1714000");
    const withContracts = placeAgencies(data, chicago).filter((a) => a.contracts.length > 0);
    expect(withContracts.length).toBeGreaterThan(10);
    const a = firstOf(withContracts);
    const html = pages("1714000").get(`il/chicago/agencies/${a.entry.slug}`);
    if (html !== undefined) {
      expect(html).toContain('id="contracts"');
      expect(text(html)).toContain("not money paid");
    }
  });
});

describe("search and Ask", () => {
  it("lead to the page from the place's search index", () => {
    const rows = placeSearchIndex(data, placeOf("1714000"))!.rows.map((r) => [r[1], r[3]]);
    expect(rows).toContainEqual(["Contracts", "agencies/contracts/"]);
    const nj = placeSearchIndex(data, placeOf("34"))!.rows.map((r) => [r[1], r[3]]);
    expect(nj).toContainEqual(["Purchasing", "agencies/contracts/"]);
  });

  it("get_contracts answers from the same file, and says why where there is none", () => {
    const out = runTool(facts, "get_contracts", { place: "Chicago", year: 2024 });
    expect(isError(out)).toBe(false);
    const o = out as Record<string, unknown> & { summary: string[] };
    expect(o.summary.join(" ")).toMatch(/not money paid/);
    expect(o.summary.join(" ")).toMatch(/never add them to the checkbook/);
    expect(JSON.stringify(o.datasets)).toContain('"lists_year":"Calendar year 2024"');
    const tx = runTool(facts, "get_contracts", { place: "Texas" }) as Record<string, unknown>;
    expect(String(tx.why)).toContain("search");
  });
});
