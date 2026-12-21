// The agency pages (site/pages/agencies.ts), rendered from the real data: what Minnesota's, New
// York City's, Kansas City's and Texas's pages say, that every link on them and every link to them
// leads to a page the build writes, that a missing layer says so and never shows zero, the size
// budget for every place with a crosswalk, the search index's agency rows, and Ask AI's get_agency.
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { AGENCY_LAYERS } from "../../schema/agencies.ts";
import { askData } from "../../site/ask/facts.ts";
import { memoryFacts } from "../../site/ask/handler.ts";
import { isError, type Facts } from "../../site/ask/tools/define.ts";
import { runTool } from "../../site/ask/tools/index.ts";
import { loadSiteData } from "../../site/load.ts";
import { agencyCrosswalk, agencyPageFor } from "../../site/pages/agencies-paths.ts";
import { FINDINGS_SHOWN, pagedAgencies } from "../../site/pages/agencies.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { findingsPath } from "../../site/pages/findings-words.ts";
import { placeSearchIndex } from "../../site/pages/place-search.ts";
import { renderPlace } from "../../site/pages/place-tabs.ts";
import { layerFiles } from "../../site/pages/extras-data.ts";
import { entryOf, firstOf } from "../../shared/must.ts";

/** Bytes per agency page (with the 2 KB of link-preview tags the build adds) and in all. */
export const AGENCY_BUDGET = { pageBytes: 60_000, totalBytes: 85_000_000 } as const;

const ROOT = join(import.meta.dirname, "..", "..");
const PLACES = { mn: "27", nyc: "3651000", kc: "2938000", tx: "48" } as const;
let data: SiteData;
const pages = new Map<string, Map<string, string>>();
let facts: Facts;

const text = (html: string) =>
  html
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<span class="sr">[^<]*<\/span>/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const main = (html: string) => html.slice(html.indexOf("<main"), html.indexOf("</main>"));
const fileOf = (id: string) => data.places.find((f) => f.place.id === id)!;
const page = (id: string, slug: string) =>
  entryOf(pages, id).get(`${fileOf(id).place.slug}/agencies/${slug}`) ?? "";

beforeAll(async () => {
  data = await loadSiteData(join(ROOT, "data"));
  for (const id of Object.values(PLACES))
    pages.set(id, new Map(renderPlace(data, fileOf(id)).map((p) => [p.path, p.html])));
  facts = memoryFacts(askData(data));
}, 300_000);

describe("Minnesota's Department of Human Services", () => {
  const html = () => page(PLACES.mn, "department-of-human-services");

  it("joins payments, payees, budget, staff and findings, each with its year and source", () => {
    const t = text(main(html()));
    expect(t).toContain("Paid, by year");
    expect(t).toMatch(/Fiscal 2015/);
    expect(t).toContain("Whom it paid");
    expect(t).toContain("Payments to individuals (names not shown)");
    expect(t).toMatch(/Its lines? in Minnesota's budget for fiscal 20\d\d/);
    expect(t).toContain("Staff and pay");
    expect(t).toContain("Recorded there as “Human Services Dept”");
    expect(t).toContain("Audit findings");
    expect(t).toContain("Names it as “Department of Human Services”");
    // Every block names its source.
    for (const id of ["ag-paid", "ag-payees", "ag-staff", "ag-findings"])
      expect(html(), id).toMatch(new RegExp(`id="${id}"[\\s\\S]*?class="card-end"`));
  });

  it("links to the payee pages, its Workforce page and the Budget tab", () => {
    const h = main(html());
    expect(h).toMatch(/href="\/mn\/agencies\/payee\/[a-z0-9-]+\/"/);
    expect(h).toContain('href="/mn/workforce/agency/human-services-dept/"');
    expect(h).toContain('href="/mn/budget/"');
  });

  it("lists at most a few findings and says how many more", () => {
    const n = (main(html()).match(/Names it as/g) ?? []).length;
    expect(n).toBeLessThanOrEqual(FINDINGS_SHOWN);
  });
});

describe("a layer the agency isn't in", () => {
  it("says so in one line and shows no figure (New York City has no checkbook)", () => {
    const t = text(main(page(PLACES.nyc, "department-of-education")));
    expect(t).toContain("there's no checkbook for New York City on this site");
    expect(t).not.toContain("Paid, by year");
    // The Department of Education's staff are seven payroll groupings, each its own row.
    expect(t).toContain("under 7 groupings");
    expect(t).toContain("DEPT OF ED PEDAGOGICAL");
  });

  it("keeps Kansas City's cost centers out of its departments", () => {
    const t = text(main(page(PLACES.kc, "fire")));
    expect(t).toContain("The checkbook records cost centers, not departments");
    expect(t).not.toContain("Paid, by year");
    expect(t).toContain("Recorded there as “KCFD”");
  });

  it("never shows a zero for a missing figure", () => {
    for (const [id, byPath] of pages)
      for (const [path, html] of byPath)
        if (new RegExp(`^${fileOf(id).place.slug}/agencies/(?!payees?/)[a-z0-9-]+$`).test(path))
          expect(text(main(html)), path).not.toMatch(/(^|\s)\$0(\s|$)/);
  });
});

describe("links", () => {
  it("every link on an agency page leads to a page the build writes", () => {
    for (const [id, byPath] of pages) {
      const slug = fileOf(id).place.slug;
      for (const [path, html] of byPath) {
        if (!new RegExp(`^${slug}/agencies/(?!payees?/)[a-z0-9-]+$`).test(path)) continue;
        for (const [, href] of main(html).matchAll(/href="(\/[^"#?]*)/g)) {
          // The Audits tab's page is the findings pages', not the place's (findings-place.ts).
          if (!href!.startsWith(`/${slug}/`) || href === `/${findingsPath(slug)}/`) continue;
          const target = href!.replace(/^\/|\/$/g, "");
          expect(byPath.has(target), `${path} → ${href}`).toBe(true);
        }
      }
    }
  });

  it("every row the crosswalk links to an agency page has one", () => {
    for (const [id, byPath] of pages) {
      const file = fileOf(id);
      const x = agencyCrosswalk(data, id)!;
      for (const a of x.agencies)
        for (const layer of AGENCY_LAYERS) {
          const ref = a[layer];
          if (ref === null) continue;
          for (const r of "ids" in ref ? ref.ids : ref.keys) {
            const href = agencyPageFor({ file, data }, layer, r);
            if (href !== null) expect(byPath.has(href.slice(1, -1)), href).toBe(true);
          }
        }
    }
  });

  it("the Payees tab's table, the Budget tab and the Workforce agency pages link to them", () => {
    const mn = entryOf(pages, PLACES.mn);
    expect(mn.get("mn/agencies")).toContain('href="/mn/agencies/department-of-human-services/"');
    expect(mn.get("mn/budget")).toContain('href="/mn/agencies/department-of-human-services/"');
    expect(mn.get("mn/workforce/agency/human-services-dept")).toContain(
      'href="/mn/agencies/department-of-human-services/"',
    );
    expect(entryOf(pages, PLACES.tx).get("tx/budget")).toContain(
      'href="/tx/agencies/health-and-human-services-commission/"',
    );
  });

  it("the place's search index leads its agency rows to them", () => {
    const index = placeSearchIndex(data, fileOf(PLACES.mn))!;
    const rows = index.rows.filter(
      (r) => r[0] === "a" && r[3] === "agencies/department-of-human-services/",
    );
    expect(rows.length).toBeGreaterThan(0);
    const tx = placeSearchIndex(data, fileOf(PLACES.tx))!;
    expect(
      tx.rows.some(
        (r) => r[0] === "a" && r[3] === "agencies/health-and-human-services-commission/",
      ),
    ).toBe(true);
  });
});

describe("size budget", () => {
  it(`keeps every agency page under ${AGENCY_BUDGET.pageBytes / 1000} KB, and all under ${AGENCY_BUDGET.totalBytes / 1e6} MB`, () => {
    let total = 0;
    let n = 0;
    const ids = [...layerFiles(data, "agencies").keys()];
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      const file = fileOf(id);
      const own = pages.get(id) ?? new Map(renderPlace(data, file).map((p) => [p.path, p.html]));
      const want = new Set(
        pagedAgencies({ data, file }).map((a) => `${file.place.slug}/agencies/${a.entry.slug}`),
      );
      for (const path of want) {
        const html = own.get(path);
        expect(html, path).toBeDefined();
        const bytes = Buffer.byteLength(html!) + 2048;
        expect(bytes, path).toBeLessThanOrEqual(AGENCY_BUDGET.pageBytes);
        total += bytes;
        n++;
      }
    }
    console.log(`Agency pages: ${n}, ${(total / 1e6).toFixed(1)} MB`);
    expect(total).toBeLessThanOrEqual(AGENCY_BUDGET.totalBytes);
  }, 600_000);
});

describe("Ask AI's get_agency", () => {
  it("returns the joined facts, with the page as its source", () => {
    const out = runTool(facts, "get_agency", { place: "Minnesota", agency: "human services" });
    if (isError(out)) throw new Error(out.error);
    expect(out.agency).toBe("Department of Human Services");
    expect(firstOf(out.sources).href).toBe("/mn/agencies/department-of-human-services/");
    expect(out.checkbook).not.toBeNull();
    expect(out.budget).not.toBeNull();
    expect(out.payroll).not.toBeNull();
    expect(out.summary.join(" ")).toMatch(
      /checkbook records \$[\d.]+ billion paid in fiscal 20\d\d/,
    );
  });

  it("says why a layer is missing, and keeps Kansas City's cost centers apart", () => {
    const kc = runTool(facts, "get_agency", { place: "Kansas City", agency: "fire" });
    if (isError(kc)) throw new Error(kc.error);
    expect(kc.checkbook).toBeNull();
    expect(JSON.stringify(kc.missing)).toContain("cost centers, not departments");
    const nyc = runTool(facts, "get_agency", { place: "New York City", agency: "education" });
    if (isError(nyc)) throw new Error(nyc.error);
    expect(JSON.stringify(nyc.missing)).toContain("No checkbook");
  });

  it("errs plainly for a place without a crosswalk or an agency it doesn't have", () => {
    const none = runTool(facts, "get_agency", { place: "Detroit", agency: "health" });
    expect(isError(none)).toBe(true);
    const miss = runTool(facts, "get_agency", { place: "Minnesota", agency: "zzz unknown" });
    expect(isError(miss)).toBe(true);
  });
});
