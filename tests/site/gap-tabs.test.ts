// The Budget and Agencies & payees tabs of places without that data (site/pages/gap-tabs.ts,
// data/gaps.json): every state and city has both tabs; a tab without data says why, in words for
// readers with the official page to look at, or plainly that it hasn't been added yet; and no
// reason speaks of agents, Claude or the services that guard a site.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { payrollDrift, payrollGaps } from "../../pipeline/payroll/gaps.ts";
import { INTERNAL_WORDS, validateGapsFile, type GapsFile } from "../../schema/gaps.ts";
import type { PlaceFile } from "../../schema/types.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { extras, payrollScope } from "../../site/pages/extras-data.ts";
import { payrollGapNote } from "../../site/pages/payroll.ts";
import type { Context } from "../../site/pages/place.ts";
import { placeScopes, tabsFor } from "../../site/pages/tabs.ts";
import { siteData, sitePages, type SitePages } from "./site-pages.ts";
import { sitemapXml } from "../../site/seo/files.ts";
import { inventoryFileSchema } from "../../schema/inventory.ts";
import { readJson } from "../../shared/read-json.ts";

const ROOT = join(import.meta.dirname, "..", "..");
let data: SiteData;
let pages: SitePages;
let gaps: GapsFile;

beforeAll(async () => {
  data = await siteData();
  // Every page, read from disk one at a time (site-pages.ts).
  pages = await sitePages("site");
  gaps = validateGapsFile(JSON.parse(readFileSync(join(ROOT, "data", "gaps.json"), "utf8")));
}, 300_000);

const places = (): PlaceFile[] => data.places.filter((f) => f.place.kind !== "federal");

/** Visible text of a page's main content. */
const mainText = (html: string): string =>
  html
    .slice(html.indexOf("<main"), html.indexOf("</main>"))
    .replace(/<svg[\s\S]*?<\/svg>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ");

/** The "Why there's no …" panel of a page, as text. */
const why = (html: string): string => {
  const at = html.indexOf('class="note-title">Why there&#39;s no', html.indexOf("<main"));
  if (at < 0) return "";
  const start = html.lastIndexOf('<div class="note">', at);
  return mainText(`<main>${html.slice(start, html.indexOf('id="instead"', at))}</main>`);
};

/** The scope a payroll file describes: the state's or the city's own government. */
const ownScope = (f: PlaceFile) => payrollScope(f);

const hasData = (f: PlaceFile, dataset: "checkbook" | "budget" | "payroll"): boolean =>
  dataset === "checkbook"
    ? extras(data, f).checkbook !== null
    : dataset === "budget"
      ? extras(data, f).budgets.length > 0
      : extras(data, f).payrollFor(ownScope(f)) !== null;

/** The Workforce tab of a place's own government, if it has one. */
const workforcePage = (f: PlaceFile): string | undefined => {
  const tab = tabsFor(data, f, ownScope(f)).find((t) => t.key === "workforce");
  return tab === undefined ? undefined : pages.get(tab.path);
};

/** The "Why there's no payroll file here" panel of a Workforce tab, as text. */
const payrollWhy = (html: string): string => {
  const at = html.indexOf('id="why-payroll"');
  if (at < 0) return "";
  return mainText(`<main>${html.slice(at, html.indexOf("</div>", at))}</main>`);
};

describe("Budget and Agencies & payees on every place", () => {
  it("are tabs of every state and city, in every scope, each a page", () => {
    for (const f of places())
      for (const scope of placeScopes(f)) {
        const tabs = tabsFor(data, f, scope);
        for (const key of ["budget", "agencies"] as const) {
          const tab = tabs.find((t) => t.key === key);
          expect(tab, `${f.place.slug} ${key}`).toBeDefined();
          expect(pages.has(tab?.path ?? ""), `/${tab?.path}/`).toBe(true);
        }
      }
  });

  it("say why there is no data, or that it hasn't been added yet", () => {
    let reasons = 0;
    let notYet = 0;
    for (const f of places())
      for (const [dataset, path] of [
        ["checkbook", "agencies"],
        ["budget", "budget"],
      ] as const) {
        if (hasData(f, dataset)) continue;
        const html = pages.get(`${f.place.slug}/${path}`) ?? "";
        const panel = why(html);
        expect(panel, `/${f.place.slug}/${path}/`).toContain(
          dataset === "budget" ? "Why there's no budget here" : "Why there's no checkbook here",
        );
        const gap = data.gaps?.get(`${f.place.id} ${dataset}`);
        if (gap === undefined) {
          expect(panel, `/${f.place.slug}/${path}/`).toContain(
            "It hasn't been added to this site yet",
          );
          notYet += 1;
        } else {
          expect(panel, `/${f.place.slug}/${path}/`).toContain(gap.text);
          for (const l of gap.links) expect(html).toContain(`href="${l.url}"`);
          expect(panel).toMatch(/Checked [A-Z][a-z]+ \d{1,2}, \d{4}\./);
          reasons += 1;
        }
        // And what the site shows instead, always ending with Sources.
        expect(mainText(html), `/${f.place.slug}/${path}/`).toContain(
          "What this site shows instead",
        );
        expect(html).toContain(`href="/${f.place.slug}/sources/"`);
      }
    expect(reasons).toBeGreaterThan(70);
    expect(notYet).toBeGreaterThan(0);
  });

  it("render Texas's and Vermont's reasons in readers' words", () => {
    const tx = why(pages.get("tx/agencies") ?? "");
    expect(tx).toContain("Texas doesn't publish its payments as a downloadable file");
    expect(pages.get("tx/agencies")).toContain('href="https://comptroller.texas.gov/');
    const vt = why(pages.get("vt/budget") ?? "");
    expect(vt).toContain("finance department's website has rules for automated tools");
    expect(vt).toContain("don't allow collecting");
    expect(vt).toContain("December 14, 2026");
    // Alaska's budget has data now (Legislative Finance), so it shows no gap reason.
    expect(pages.get("ak/budget")).not.toContain("Why there's no budget here");
  });

  it("are in the sitemap", () => {
    const xml = sitemapXml([...pages.paths], data.updated);
    expect(xml).toContain("/tx/agencies/</loc>");
    expect(xml).toContain("/ak/budget/</loc>");
  });

  it("Workforce says why there's no payroll file, and only where there is none", () => {
    let reasons = 0;
    let notYet = 0;
    for (const f of places()) {
      const html = workforcePage(f);
      if (html === undefined) continue;
      const where = `${f.place.slug} workforce`;
      const panel = payrollWhy(html);
      if (hasData(f, "payroll")) {
        expect(html, where).not.toContain("no payroll file here");
        continue;
      }
      // Census's view, then the reason or that the file hasn't been added.
      expect(mainText(html), where).toContain("Annual Survey of Public Employment and Payroll");
      expect(panel, where).toContain("Why there's no payroll file here");
      const gap = data.gaps?.get(`${f.place.id} payroll`);
      if (gap === undefined) {
        expect(panel, where).toContain("own payroll file hasn't been added to this site yet");
        notYet += 1;
      } else {
        expect(panel, where).toContain(gap.text);
        for (const l of gap.links)
          expect(html, where).toContain(`href="${l.url.replace(/&/g, "&amp;")}"`);
        expect(panel, where).toMatch(/Checked [A-Z][a-z]+ \d{1,2}, \d{4}\./);
        reasons += 1;
      }
      expect(panel, where).not.toMatch(INTERNAL_WORDS);
    }
    expect(reasons).toBeGreaterThan(70);
    // Every place now has a payroll file or a recorded gap; the "not added yet" wording is
    // tested on a fixture below.
    expect(notYet).toBe(0);
    // Milwaukee, as request 29 asked.
    const mke = payrollWhy(pages.get("wi/milwaukee/workforce") ?? "");
    expect(mke).toContain("the portal doesn't allow automated collection");
    expect(pages.get("wi/milwaukee/workforce")).toContain(
      'href="https://data.milwaukee.gov/dataset/city-employee-salary-data"',
    );
  });

  it("Workforce says plainly when a payroll file hasn't been added yet (fixture)", () => {
    // A place with no payroll file and no recorded gap: Milwaukee, with its gap removed.
    const f = places().find((x) => x.place.id === "5553000")!;
    const c = {
      data: { ...data, gaps: new Map() },
      file: f,
      name: f.place.name,
    } as unknown as Context;
    const panel = mainText(`<main>${payrollGapNote(c)}</main>`);
    expect(panel).toContain("Why there's no payroll file here");
    expect(panel).toContain("Milwaukee's own payroll file hasn't been added to this site yet");
    expect(panel).not.toMatch(INTERNAL_WORDS);
  });

  it("keep the Sources tab's coverage list in step", () => {
    const tx = mainText(pages.get("tx/sources") ?? "");
    expect(tx).toContain("Texas doesn't publish its payments as a downloadable file");
    expect(tx).toContain("Why there's no checkbook here");
    // The payroll line points to the Workforce tab's reason.
    const ca = pages.get("ca/sources") ?? "";
    expect(mainText(ca)).toContain("its pay website has rules for automated tools");
    expect(ca).toContain('href="/ca/workforce/#why-payroll"');
  });
});

describe("data/gaps.json", () => {
  it("never speaks of Claude, agents, robots.txt or the services that guard a site", () => {
    for (const g of gaps.gaps) {
      for (const words of [g.text, ...g.links.map((l) => l.label)])
        expect(words, `${g.placeId} ${g.dataset}`).not.toMatch(INTERNAL_WORDS);
      expect(g.text).not.toMatch(/claude|anthropic|agent|cloudflare|akamai|cloudfront|imperva/i);
    }
    // The rendered panels too.
    for (const f of places())
      for (const path of ["agencies", "budget"]) {
        const panel = why(pages.get(`${f.place.slug}/${path}`) ?? "");
        expect(panel, `/${f.place.slug}/${path}/`).not.toMatch(INTERNAL_WORDS);
      }
  });

  it("refuses a reason in working-note words", () => {
    const entry = {
      placeId: "48",
      dataset: "checkbook",
      reason: "blocks_automated",
      text: "The site answers our agents with a Cloudflare challenge, so nothing was read.",
      links: [],
      checked: "2026-12-14",
    };
    expect(() => validateGapsFile({ about: "x", gaps: [entry] })).toThrow();
    expect(() =>
      validateGapsFile({
        about: "x",
        gaps: [{ ...entry, text: "Checked on 2026-12-14: the site refuses automated collection." }],
      }),
    ).toThrow();
    expect(() =>
      validateGapsFile({
        about: "x",
        gaps: [{ ...entry, text: "The state's website doesn't allow automated collection." }],
      }),
    ).not.toThrow();
  });

  it("keeps data/payroll, the gaps, the inventory and the triage table in step", () => {
    // Every place is built or a gap, and the inventory and triage row say which.
    expect(payrollDrift()).toEqual([]);
  });

  it("has the payroll entries pipeline/payroll/gaps.ts writes from the inventory", () => {
    // payrollGaps() stops on a blocked place without a sentence, or a sentence without one.
    const want = payrollGaps();
    expect(gaps.gaps.filter((g) => g.dataset === "payroll")).toEqual(want);
  });

  it("has a reason for every blocked checkbook, budget and payroll file in the inventory without data", () => {
    const dir = join(ROOT, "data", "inventory");
    const missing: string[] = [];
    const blocked = new Set<string>();
    for (const name of readdirSync(dir).filter((n) => /^\d+\.json$/.test(n))) {
      const id = name.replace(/\.json$/, "");
      const inv = readJson(join(dir, name), inventoryFileSchema);
      for (const [item, dataset] of [
        ["checkbook", "checkbook"],
        ["budget_enacted", "budget"],
        ["budget_proposed", "budget"],
        ["payroll", "payroll"],
      ] as const) {
        if (inv.items[item].blocked !== true) continue;
        blocked.add(`${id} ${dataset}`);
        const f = places().find((p) => p.place.id === id);
        if (f === undefined || hasData(f, dataset)) continue;
        // A newly blocked route needs a reader-facing reason in data/gaps.json.
        if (data.gaps?.get(`${id} ${dataset}`) === undefined) missing.push(`${id} ${dataset}`);
      }
      // A place's own grant dataset that isn't built says why on its Grants page.
      if (inv.items.grants.blocked === true) {
        blocked.add(`${id} grants`);
        if (data.gaps?.get(`${id} grants`) === undefined) missing.push(`${id} grants`);
      }
      // So does a place's own contract data that isn't built, on its Payees tab.
      if (inv.items.contracts.blocked === true) {
        blocked.add(`${id} contracts`);
        if (data.gaps?.get(`${id} contracts`) === undefined) missing.push(`${id} contracts`);
      }
      // So does a state auditor's report list the site can't read, on the Audits page.
      if (inv.items.auditor_reports?.blocked === true) {
        blocked.add(`${id} auditor_reports`);
        if (data.gaps?.get(`${id} auditor_reports`) === undefined)
          missing.push(`${id} auditor_reports`);
      }
    }
    expect(missing).toEqual([]);
    // And every reason is for a route the inventory marks blocked. Local-government reasons
    // aren't inventory routes: pipeline/local/gaps.ts writes them, tests/local checks them. Nor
    // are fiscal-condition reasons, about national sources (tests/fiscal/gap.test.ts), nor tax
    // breaks and capital, whose pipelines write them (tests/tax-breaks, tests/capital).
    const own = new Set(["local", "fiscal", "tax_breaks", "capital"]);
    for (const g of gaps.gaps.filter((x) => !own.has(x.dataset)))
      expect(blocked.has(`${g.placeId} ${g.dataset}`), `${g.placeId} ${g.dataset}`).toBe(true);
  });
});

describe("years a checkbook doesn't cover", () => {
  it("are said on its page, never left blank", () => {
    for (const f of places()) {
      const file = extras(data, f).checkbook;
      if (file === null || file.coverage.missingYears.length === 0) continue;
      const text = mainText(pages.get(`${f.place.slug}/agencies`) ?? "");
      expect(text, f.place.slug).toContain("Years not available");
      const first = Math.min(...file.coverage.missingYears.map((m) => m.fiscalYear));
      expect(text, f.place.slug).toContain(`Fiscal ${first}`);
    }
  });
});
