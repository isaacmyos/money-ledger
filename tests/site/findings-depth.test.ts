// The Audits page's two blocks beyond a place's own single audit (site/pages/findings-depth.ts),
// rendered from the real data: subrecipients' single audits for every state and city, with what
// the record covers said on the page; the state auditor's latest reports where indexed, or why
// not; the agency pages they join; the place's search index; and Ask AI's get_audits.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { layerFile } from "../../site/pages/extras-data.ts";
import { findingsPages } from "../../site/pages/findings-place.ts";
import { placeAgencies } from "../../site/pages/agency-join.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { looksLikePerson } from "../../pipeline/findings/subrecipients/aggregate.ts";
import { entryOf } from "../../shared/must.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let facts: Facts;
let audits: Map<string, string>;

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  facts = memoryFacts(askData(data));
  audits = new Map(findingsPages(data).map((p) => [p.path, p.html]));
}, 180_000);

describe("subrecipients on the Audits page", () => {
  it("appear for every state and city, with what they cover", () => {
    for (const [path, html] of audits) {
      expect(html, path).toContain('id="subrecipients"');
      const t = text(html);
      expect(t, path).toContain("Organizations it passed federal money to");
      expect(t, path).toContain("Only organizations that spent enough federal money");
      expect(t, path).toContain("Only federal money");
    }
  });

  it("show Minnesota's counts by year and its largest subrecipients with findings, linked to FAC", () => {
    const html = entryOf(audits, "mn/audit-findings");
    const block = html.slice(html.indexOf('id="subrecipients"'));
    expect(block).toMatch(/<th scope="row">2025<\/th><td class="st-num">\d{3}<\/td>/);
    expect(block).toContain("https://app.fac.gov/dissemination/summary/");
    expect(text(block)).toContain("Largest with findings, audit year 2025");
    // The page's jump chip leads to it.
    expect(html).toContain('href="#subrecipients"');
  });

  it("never lists a name that could be a person's", () => {
    for (const f of data.places) {
      const s = layerFile(data, "subrecipients", f.place.id);
      for (const y of s?.years ?? [])
        for (const x of y.largest) expect(looksLikePerson(x.name)).toBe(false);
    }
  });
});

describe("the state auditor's reports", () => {
  it("list the latest reports where indexed, side by side with the subrecipients", () => {
    const html = entryOf(audits, "mn/audit-findings");
    expect(html).toContain('id="auditor-reports"');
    expect(html).toMatch(/<div class="af-depth"><div class="g2">/);
    const start = html.indexOf('id="auditor-reports"');
    const t = text(html.slice(start, html.indexOf("</section>", start)));
    expect(t).toContain("Reports from the Minnesota Office of the Legislative Auditor");
    expect(t).toMatch(
      /(January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d/,
    );
    expect(t).not.toMatch(/\d{4}-\d{2}/);
  });

  it("say why where the office's site refuses us, and link the office otherwise", () => {
    const ak = text(entryOf(audits, "ak/audit-findings"));
    expect(ak).toContain("Why the state auditor's reports aren't listed here");
    expect(ak).toContain("rules for automated tools");
    const oh = entryOf(audits, "oh/audit-findings");
    expect(oh).toContain('href="https://ohioauditor.gov/"');
  });

  it("don't appear for a city", () => {
    expect(entryOf(audits, "tx/houston/audit-findings")).not.toContain('id="auditor-reports"');
  });
});

describe("agency pages", () => {
  it("show what came through an agency and the auditor's reports on it", () => {
    const mn = data.places.find((p) => p.place.id === "27")!;
    const agri = placeAgencies(data, mn).find((a) => a.entry.slug === "department-of-agriculture")!;
    expect(agri.depth.passThrough[0]?.name.name).toBe("Minnesota Department of Agriculture");
    expect(agri.depth.reports.some((r) => r.title.includes("Elk"))).toBe(true);
    const page = renderPlace(data, mn).find(
      (p) => p.path === "mn/agencies/department-of-agriculture",
    )!;
    expect(page.html).toContain('id="ag-depth"');
  });
});

describe("search and Ask", () => {
  it("lead to the blocks from the place's search index", () => {
    const mn = data.places.find((p) => p.place.id === "27")!;
    const rows = placeSearchIndex(data, mn)!.rows.map((r) => [r[1], r[3]]);
    expect(rows).toContainEqual(["Subrecipients' single audits", "audit-findings/#subrecipients"]);
    expect(rows).toContainEqual([
      "Minnesota Office of the Legislative Auditor reports",
      "audit-findings/#auditor-reports",
    ]);
  });

  it("get_audits answers from the same files", () => {
    const out = runTool(facts, "get_audits", { place: "Minnesota" });
    expect(isError(out)).toBe(false);
    const o = out as Record<string, unknown> & { summary: string[] };
    expect(JSON.stringify(o.subrecipients)).toContain("subrecipients_with_single_audits");
    expect(JSON.stringify(o.state_auditor_reports)).toContain("Legislative Auditor");
    expect(o.summary.join(" ")).toMatch(/never add them together/);
    const ak = runTool(facts, "get_audits", { place: "Alaska" }) as Record<string, unknown>;
    expect(String(ak.state_auditor_reports)).toContain("automated tools");
  });
});
