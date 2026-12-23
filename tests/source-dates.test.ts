// When a publisher last updated a source, and its page (docs/source-dates.md): naming the portal
// dataset behind a URL, reading its metadata, ranking the evidence, printed dates, pages, and the
// one rule for "updated since we retrieved".
import { describe, expect, it } from "vitest";
import { crawlDelayMs, clearRobotsCache, setRobotsBody } from "../pipeline/lib/fetch/robots.ts";
import {
  bestUpdated,
  lastModifiedIso,
  metadataUrl,
  portalKeyOf,
  portalKeysInWords,
  readPortalDate,
  type PortalKey,
} from "../pipeline/lib/source-dates.ts";
import { derivedPortalPage, looksLikePage } from "../pipeline/lib/receipt-stamp.ts";
import { printedDate } from "../pipeline/refresh/dates.ts";
import type { SourceUpdated } from "../schema/types.ts";
import { updatedSinceRetrieved } from "../shared/source-updated.ts";

describe("the portal dataset behind a URL", () => {
  it("names Socrata queries, views and permalinks", () => {
    const k: PortalKey = { kind: "socrata", host: "data.ct.gov", id: "ajdm-rvz7" };
    expect(portalKeyOf("https://data.ct.gov/resource/ajdm-rvz7.json?%24query=SELECT%201")).toEqual(
      k,
    );
    expect(portalKeyOf("https://data.ct.gov/api/views/ajdm-rvz7.json")).toEqual(k);
    expect(portalKeyOf("https://data.ct.gov/d/ajdm-rvz7")).toEqual(k);
    expect(portalKeyOf("https://data.ct.gov/Government/State-of-CT/ajdm-rvz7")).toEqual(k);
    expect(metadataUrl(k)).toBe("https://data.ct.gov/api/views/ajdm-rvz7.json");
  });

  it("names ArcGIS layers and items, and CKAN resources and packages", () => {
    expect(
      portalKeyOf(
        "https://services2.arcgis.com/x/arcgis/rest/services/S/FeatureServer/0/query?where=1%3D1",
      ),
    ).toEqual({
      kind: "arcgis-layer",
      url: "https://services2.arcgis.com/x/arcgis/rest/services/S/FeatureServer/0",
    });
    expect(
      portalKeyOf(
        "https://www.arcgis.com/sharing/rest/content/items/d9db8b64ad22495dbc13cc18279fffad?f=json",
      ),
    ).toEqual({ kind: "arcgis-item", id: "d9db8b64ad22495dbc13cc18279fffad" });
    const sql =
      "https://data.boston.gov/api/3/action/datastore_search_sql?sql=SELECT+1+FROM+%228f2971f0-7a0d-401d-8376-0289e3b810ba%22";
    expect(portalKeyOf(sql)).toEqual({
      kind: "ckan-resource",
      host: "data.boston.gov",
      id: "8f2971f0-7a0d-401d-8376-0289e3b810ba",
    });
    expect(
      portalKeyOf("https://data.boston.gov/api/3/action/package_show?id=operating-budget"),
    ).toEqual({
      kind: "ckan-package",
      host: "data.boston.gov",
      id: "operating-budget",
    });
    expect(
      portalKeyOf("https://budget.alabama.gov/wp-content/uploads/2026/01/Report.pdf"),
    ).toBeNull();
  });

  it("finds the datasets a receipt names in words, but not a year range", () => {
    expect(portalKeysInWords("Open Expenditures (data.ct.gov ajdm-rvz7), fiscal 2020")).toEqual([
      { kind: "socrata", host: "data.ct.gov", id: "ajdm-rvz7" },
    ]);
    expect(portalKeysInWords("open.fiscal.ca.gov 2019-2020 files")).toEqual([]);
  });
});

describe("portal metadata", () => {
  it("reads Socrata's rowsUpdatedAt, and the dataset's permalink", () => {
    const k = { kind: "socrata" as const, host: "data.ct.gov", id: "ajdm-rvz7" };
    expect(
      readPortalDate(k, { id: "ajdm-rvz7", name: "Ledger", rowsUpdatedAt: 1734652800 }),
    ).toEqual({
      date: "2024-12-20",
      field: "rowsUpdatedAt",
      page: "https://data.ct.gov/d/ajdm-rvz7",
      name: "Ledger",
    });
  });

  it("reads an ArcGIS layer's data edit date and its item's page, and refuses an error answer", () => {
    const k = { kind: "arcgis-layer" as const, url: "https://x/FeatureServer/0" };
    const d = readPortalDate(k, {
      name: "Checks",
      serviceItemId: "d9db8b64ad22495dbc13cc18279fffad",
      editingInfo: { lastEditDate: 1700000000000, dataLastEditDate: 1734652800000 },
    });
    expect(d).toMatchObject({ date: "2024-12-20", field: "editingInfo.dataLastEditDate" });
    expect(d?.page).toBe(
      "https://www.arcgis.com/home/item.html?id=d9db8b64ad22495dbc13cc18279fffad",
    );
    expect(readPortalDate(k, { error: { code: 400 } })).toBeNull();
  });

  it("reads a CKAN resource's last_modified and says when a portal has no date", () => {
    const k = { kind: "ckan-resource" as const, host: "data.ok.gov", id: "r" };
    expect(
      readPortalDate(k, {
        success: true,
        result: {
          package_id: "p",
          last_modified: "2025-03-01T10:00:00",
          metadata_modified: "2026-01-01T00:00:00",
        },
      }),
    ).toMatchObject({
      date: "2025-03-01",
      field: "last_modified",
      page: "https://data.ok.gov/dataset/p",
    });
    expect(readPortalDate(k, { success: false })).toBeNull();
    expect(readPortalDate({ kind: "arcgis-item", id: "a" }, { title: "T" })).toMatchObject({
      date: null,
    });
  });
});

describe("ranking the evidence", () => {
  const portal: SourceUpdated = {
    date: "2026-12-01",
    basis: "portal-metadata",
    checked: "2026-12-23",
  };
  const printed: SourceUpdated = { date: "2025-01", basis: "document-date", detail: "p. 1" };
  const header: SourceUpdated = { date: "2026-02-01", basis: "http-last-modified" };
  const none: SourceUpdated = { date: null, basis: "not-stated", detail: "Looked" };

  it("takes portal metadata, then a printed date, then Last-Modified, never a guess", () => {
    expect(bestUpdated([header, printed, portal, none])).toBe(portal);
    expect(bestUpdated([header, printed, none])).toBe(printed);
    expect(bestUpdated([none, header])).toBe(header);
    expect(bestUpdated([null, undefined])).toBeNull();
  });

  it("of two portal dates, keeps the one checked last", () => {
    const older = { ...portal, date: "2026-11-01", checked: "2026-12-12" };
    expect(bestUpdated([portal, older])).toBe(portal);
  });

  it("reads Last-Modified headers", () => {
    expect(lastModifiedIso("Thu, 05 Mar 2020 16:02:47 GMT")).toBe("2020-03-05T16:02:47Z");
    expect(lastModifiedIso("not a date")).toBeNull();
    expect(lastModifiedIso(null)).toBeNull();
  });

  it("calls a source updated since we retrieved it only on a later day, by a publisher's system", () => {
    expect(updatedSinceRetrieved(portal, "2026-11-30")).toBe(true);
    expect(updatedSinceRetrieved(portal, "2026-12-01")).toBe(false);
    expect(updatedSinceRetrieved({ ...printed, date: "2027-01-01" }, "2026-12-01")).toBe(false);
    expect(updatedSinceRetrieved(none, "2026-12-01")).toBe(false);
  });
});

describe("printed dates", () => {
  it("reads a date after a cue word, the latest of several, with its page", () => {
    const pages = ["Budget in Brief\n", "Published January 15, 2025\nRevised March 2025\n"];
    expect(printedDate(pages, "2026-12-12", 2026)).toEqual({
      date: "2025-03",
      page: 2,
      text: "Revised March 2025",
    });
  });

  it("reads a date alone on a line of the title page, and nothing in running text", () => {
    expect(printedDate(["  STATE OF X\n   January 2021\n"], "2026-12-12", 2022)).toMatchObject({
      date: "2021-01",
      page: 1,
    });
    expect(
      printedDate(["Revenue grew in January 2021 and again later."], "2026-12-12", 2022),
    ).toBeNull();
  });

  it("refuses a date after our retrieval, or long before the year the book covers", () => {
    expect(printedDate(["Released January 5, 2027"], "2026-12-12", 2027)).toBeNull();
    expect(printedDate(["Published May 2001"], "2026-12-12", 2026)).toBeNull();
  });
});

describe("pages", () => {
  it("knows a page from a file, a query or an API", () => {
    expect(looksLikePage("https://data.boston.gov/dataset/capital-budget")).toBe(true);
    expect(looksLikePage("https://app.fac.gov/dissemination/search/")).toBe(true);
    expect(looksLikePage("https://budget.alabama.gov/wp-content/uploads/2026/01/Report.pdf")).toBe(
      false,
    );
    expect(looksLikePage("https://data.ct.gov/resource/ajdm-rvz7.json")).toBe(false);
    expect(looksLikePage("https://api.fiscaldata.treasury.gov/services/api/x")).toBe(false);
    expect(looksLikePage("https://www.auditor.ca.gov/wp-json/wp/v2/posts?page=1")).toBe(false);
    expect(looksLikePage("https://openbudget.nv.gov/OpenGov/Download.aep?format=csv")).toBe(false);
  });

  it("derives a portal dataset's page from its id where it can", () => {
    expect(derivedPortalPage({ kind: "socrata", host: "data.ct.gov", id: "ajdm-rvz7" })).toBe(
      "https://data.ct.gov/d/ajdm-rvz7",
    );
    expect(
      derivedPortalPage({ kind: "arcgis-layer", url: "https://x/FeatureServer/0" }),
    ).toBeNull();
  });
});

describe("robots.txt Crawl-delay", () => {
  it("is honored for our groups only", () => {
    clearRobotsCache();
    setRobotsBody(
      "https://a.example.gov",
      "User-agent: *\nCrawl-delay: 10\n\nUser-agent: OtherBot\nCrawl-delay: 99",
    );
    expect(crawlDelayMs("https://a.example.gov/x")).toBe(10_000);
    setRobotsBody("https://b.example.gov", null);
    expect(crawlDelayMs("https://b.example.gov/x")).toBe(0);
    clearRobotsCache();
  });
});
