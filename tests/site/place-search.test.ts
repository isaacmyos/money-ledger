// Each place's own search index (site/pages/place-search.ts), built from the real data: every row
// leads to a page the site has, the agencies, payees, job titles and local governments a reader
// would look for are in it under the place's own words, it names no person, and it stays small.
import { gzipSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { INDIVIDUALS_LABEL } from "../../schema/checkbook.ts";
import type { SiteData } from "../../site/pages/data.ts";
import { extras, payrollScope } from "../../site/pages/extras-data.ts";
import { localFile } from "../../site/pages/local.ts";
import { payeeLedger } from "../../site/pages/payees.ts";
import {
  PLACE_SEARCH_BUDGET,
  placeSearchFiles,
  placeSearchHrefs,
  placeSearchIndex,
  placeSearchProblems,
} from "../../site/pages/place-search.ts";
import { fromPlace, type PlaceIndex, type Row } from "../../site/ui/search-rank.ts";
import { siteDataWithTransparency, sitePages, type SitePages } from "./site-pages.ts";
import { capture } from "../../shared/must.ts";

let data: SiteData;
let pages: SitePages;

beforeAll(async () => {
  data = await siteDataWithTransparency();
  // Every page the build writes, transparency included (site-pages.ts).
  pages = await sitePages("with-transparency");
}, 300_000);

const indexOf = (id: string): PlaceIndex => {
  const f = data.places.find((p) => p.place.id === id)!;
  return placeSearchIndex(data, f)!;
};
const rowsOf = (id: string): Row[] => fromPlace(indexOf(id));
const find = (id: string, kind: Row["kind"], name: string): Row | undefined =>
  rowsOf(id).find((r) => r.kind === kind && r.name === name);
const pathOf = (href: string) => href.replace(/[?#].*$/, "").replace(/^\/|\/$/g, "");

describe("links", () => {
  it("lead only to pages the site has, for every state and city", () => {
    expect(placeSearchProblems(data, new Set(pages.paths))).toEqual([]);
  });

  it("land on what they name: an anchor that is there, a table that reads ?q=", () => {
    for (const id of ["27", "3651000", "2938000", "48"]) {
      const seen = new Set<string>();
      for (const href of placeSearchHrefs(indexOf(id))) {
        const key = href.replace(/\?q=.*$/, "?q=");
        if (seen.has(key)) continue;
        seen.add(key);
        const html = pages.html(pathOf(href));
        const anchor = /#([\w-]+)$/.exec(href)?.[1];
        if (anchor !== undefined) expect(html, href).toContain(`id="${anchor}"`);
        if (href.includes("?q=")) expect(html, href).toMatch(/<input[^>]*name="q"/);
      }
    }
  });

  it("are named by the tab bar of every page of a place, and the file is written there", () => {
    const files = new Set(placeSearchFiles(data).map((f) => f.path));
    for (const path of ["mn", "mn/agencies/payees", "mn/workforce/jobs", "mo/kansas-city/budget"]) {
      const m = /data-search-index="\/([^"]+)"/.exec(pages.html(path));
      expect(m?.[1], path).toBeDefined();
      expect(files.has(capture(m!, 1)), path).toBe(true);
    }
    expect(pages.html("compare")).not.toContain("data-search-index");
  });
});

describe("what a reader finds", () => {
  it("Minnesota: agencies, payees, job titles, local governments and tabs", () => {
    // Its joined page (pages/agencies.ts), which has who it paid, its budget, staff and audits.
    expect(find("27", "agency", "Department of Human Services")?.href).toBe(
      "/mn/agencies/department-of-human-services/",
    );
    expect(find("27", "payee", "BLUE PLUS")?.href).toBe("/mn/agencies/payee/blue-plus/");
    expect(find("27", "job", "Community College Faculty")?.href).toBe(
      "/mn/workforce/job/community-college-faculty/",
    );
    expect(find("27", "local", "Hennepin County")?.href).toBe("/mn/local/hennepin-county/");
    expect(find("27", "local", "Minneapolis City")?.href).toBe("/mn/minneapolis/");
    expect(find("27", "page", "Budget")?.href).toBe("/mn/budget/");
    expect(find("27", "page", "Audits")?.href).toBe("/mn/audit-findings/");
    expect(indexOf("27").find.p).toBe("/mn/agencies/payees/");
  });

  it("every local government in the Local tab, with a page or its row in the table", () => {
    for (const id of ["27", "48"]) {
      const lf = localFile(data, id)!;
      const local = rowsOf(id).filter((r) => r.kind === "local");
      expect(local).toHaveLength(lf.units.length);
      expect(local.filter((r) => !r.href.includes("?q=")).length).toBeGreaterThan(40);
    }
    expect(find("48", "local", "Harris County")?.href).toBe("/tx/local/harris-county/");
  });

  it("New York City: its payroll's departments and job titles", () => {
    expect(indexOf("3651000").labels).toEqual({ agency: "Departments", job: "Job titles" });
    expect(find("3651000", "agency", "POLICE DEPARTMENT")?.href).toBe(
      "/ny/new-york-city/agencies/police-department/",
    );
    expect(find("3651000", "job", "TEACHER")?.href).toBe(
      "/ny/new-york-city/workforce/job/teacher/",
    );
  });

  it("Kansas City: cost centers, called that, beside its payroll's departments", () => {
    const kc = indexOf("2938000");
    expect(kc.labels.agency).toBe("Cost centers and departments");
    const snow = find("2938000", "agency", "Snow And Ice Removal");
    expect(snow?.sub).toMatch(/^Cost center · paid \$/);
    expect(snow?.href).toBe("/mo/kansas-city/agencies/payees/?agency=snow-and-ice-removal#pe-all");
    expect(find("2938000", "agency", "KCFD")?.sub).toMatch(/^Department · /);
    expect(rowsOf("2938000").some((r) => r.sub.startsWith("Department · paid"))).toBe(false);
  });

  it("Texas: its payroll's agencies; no payees, since the site has no Texas checkbook", () => {
    expect(find("48", "agency", "Department of Criminal Justice")?.href).toBe(
      "/tx/agencies/texas-department-of-criminal-justice/",
    );
    expect(rowsOf("48").some((r) => r.kind === "payee")).toBe(false);
    expect(indexOf("48").find.p).toBeUndefined();
  });
});

describe("privacy", () => {
  it("lists only organizations the payee ledger names, and job titles, never a person", () => {
    for (const f of data.places) {
      const index = placeSearchIndex(data, f);
      if (index === null) continue;
      const ledger = payeeLedger(data, f.place.id);
      const orgs = new Set(ledger?.payees.map((r) => r[0].replace(/\s+/g, " ").trim()) ?? []);
      const p = extras(data, f).payrollFor(payrollScope(f));
      const jobs = new Set(p?.latest.jobs.map((j) => j.name) ?? []);
      for (const [k, name] of index.rows) {
        expect(name).not.toBe(INDIVIDUALS_LABEL);
        if (k === "p") expect(orgs.has(name), `${f.place.id} ${name}`).toBe(true);
        if (k === "j") expect(jobs.has(name), `${f.place.id} ${name}`).toBe(true);
      }
    }
  });
});

describe("size", () => {
  it(`keeps every place's index under ${PLACE_SEARCH_BUDGET / 1000} KB gzipped`, () => {
    const sizes = placeSearchFiles(data).map((f) => ({
      path: f.path,
      raw: Buffer.byteLength(f.body),
      gzip: gzipSync(f.body).length,
    }));
    const largest = sizes.reduce((a, b) => (b.gzip > a.gzip ? b : a));
    expect(largest.gzip, largest.path).toBeLessThan(PLACE_SEARCH_BUDGET);
    // Every place together, in dist/: about 8.5 MB before compression.
    expect(sizes.reduce((n, s) => n + s.raw, 0)).toBeLessThan(12_000_000);
  });
});
